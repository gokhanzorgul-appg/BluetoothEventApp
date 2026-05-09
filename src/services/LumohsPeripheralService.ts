/**
 * Lumohs BLE Peripheral Service
 * Manages BLE Peripheral functionality for Lumohs device simulation
 */

import {
  GATT_SERVICES,
  CONTROL_CHARACTERISTICS,
  TELEMETRY_CHARACTERISTICS,
  BATTERY_CHARACTERISTICS,
  DEVICE_INFO_VALUES,
  DEVICE_NAME_PREFIX,
  EventLogEntry,
} from '../constants/LumohsGATT';
import nativeLumohsPeripheral from './NativeLumohsPeripheral';

declare const atob: (data: string) => string;
declare const btoa: (data: string) => string;

let AsyncStorageModule: { getItem: Function; setItem: Function; removeItem: Function } | null = null;
try {
  // Optional dependency: if available, simulator behaves like real device persistence.
  const maybeStorage = require('@react-native-async-storage/async-storage');
  AsyncStorageModule = maybeStorage?.default ?? maybeStorage;
} catch {
  AsyncStorageModule = null;
}

const FLASH_CAPACITY_PAGES = 1904;
const STORAGE_KEY = '@lumohs/simulated_flash_v1';

type PersistedFlashState = {
  bootCount: number;
  pagesWritten: number;
  pagesUnsynced: number;
  currentSessionId: number;
  lastSessionDurationMs: number;
  lastSessionEpoch: number;
  unsyncedPageBase64: string[];
};

let inMemoryFallbackState: PersistedFlashState | null = null;
type TimerHandle = ReturnType<typeof setTimeout>;

type LightTimelineEvent = {
  deltaMs: number;
  color: number;
  brightness: number;
};

const hasLocalStorage = (): boolean => {
  try {
    return typeof globalThis !== 'undefined' && !!(globalThis as any).localStorage;
  } catch {
    return false;
  }
};

const readLocalStorageState = (): PersistedFlashState | null => {
  if (!hasLocalStorage()) return null;
  try {
    const value = (globalThis as any).localStorage.getItem(STORAGE_KEY);
    return value ? (JSON.parse(value) as PersistedFlashState) : null;
  } catch {
    return null;
  }
};

const writeLocalStorageState = (state: PersistedFlashState): boolean => {
  if (!hasLocalStorage()) return false;
  try {
    (globalThis as any).localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
};

// Binary buffer helpers (React Native compatible)
const createBuffer = (size: number): Uint8Array => new Uint8Array(size);

const writeUInt32LE = (buffer: Uint8Array, value: number, offset: number): void => {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >> 8) & 0xff;
  buffer[offset + 2] = (value >> 16) & 0xff;
  buffer[offset + 3] = (value >> 24) & 0xff;
};

const writeInt16LE = (buffer: Uint8Array, value: number, offset: number): void => {
  const uvalue = value < 0 ? 0x10000 + value : value;
  buffer[offset] = uvalue & 0xff;
  buffer[offset + 1] = (uvalue >> 8) & 0xff;
};

const writeUInt16LE = (buffer: Uint8Array, value: number, offset: number): void => {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >> 8) & 0xff;
};

const writeUInt8 = (buffer: Uint8Array, value: number, offset: number): void => {
  buffer[offset] = value & 0xff;
};

const writeInt8 = (buffer: Uint8Array, value: number, offset: number): void => {
  buffer[offset] = value < 0 ? 0x100 + value : value;
};

const bufferToBase64 = (buffer: Uint8Array): string => {
  const bytes = Array.from(buffer);
  const binString = bytes.map((byte) => String.fromCharCode(byte)).join('');
  return btoa(binString);
};

const base64ToBuffer = (base64Value: string): Uint8Array => {
  const binary = atob(base64Value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

// ============================================================================
// CRC32 (zlib/Ethernet, polynomial 0xEDB88320)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const crc32 = (buffer: Uint8Array, start = 0, endExclusive = buffer.length): number => {
  let crc = 0xffffffff;
  for (let i = start; i < endExclusive; i++) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

const isBuffer = (obj: any): obj is Uint8Array => {
  return obj instanceof Uint8Array;
};

class LumohsPeripheralService {
  private deviceName: string;
  private isAdvertising: boolean = false;
  private isClientConnected: boolean = false;
  private batteryLevel: number = 100;
  private currentSessionId: number = 0;
  private sessionStartTime: number = 0;
  private sessionStartEpoch: number = 0;
  private eventLog: EventLogEntry[] = [];
  private lightStatus: number = 0x0000; // All LEDs off by default
  private sessionInterval: TimerHandle | null = null;
  private sessionActivationTimeout: TimerHandle | null = null;
  private reconnectTimeout: TimerHandle | null = null;
  private bootCount: number = 0;
  private pagesWritten: number = 0;
  private pagesUnsynced: number = 0;
  private lastSessionDurationMs: number = 0;
  private sessionState: number = 0; // 0=IDLE, 1=ARMED, 2=ACTIVE

  private flashPages: Uint8Array[] = [];
  private syncInProgress: boolean = false;
  private syncChunkSize: number = 244; // MTU 247 => 244B payload
  private storageReady: boolean = false;
  private ackedPageSeqs: Set<number> = new Set();
  private lightTimeline: LightTimelineEvent[] = [];

  // Event listeners for characteristic updates
  private listeners: Map<string, Set<(data: any) => void>> = new Map();

  constructor() {
    // Generate device name with last 2 bytes of MAC (simulated)
    const randomHex = Math.floor(Math.random() * 0xffff)
      .toString(16)
      .toUpperCase()
      .padStart(4, '0');
    this.deviceName = `${DEVICE_NAME_PREFIX}${randomHex}`;
    this.bootCount = Math.floor(Math.random() * 100) + 1;
    
    // Setup native event listeners
    this.setupNativeListeners();
    void this.loadPersistedFlashState();
  }

  private buildPersistedState = (): PersistedFlashState => ({
    bootCount: this.bootCount >>> 0,
    pagesWritten: this.pagesWritten >>> 0,
    pagesUnsynced: this.pagesUnsynced >>> 0,
    currentSessionId: this.currentSessionId >>> 0,
    lastSessionDurationMs: this.lastSessionDurationMs >>> 0,
    lastSessionEpoch: this.sessionStartEpoch >>> 0,
    unsyncedPageBase64: this.flashPages.map(bufferToBase64),
  });

  private async savePersistedFlashState(): Promise<void> {
    const state = this.buildPersistedState();
    if (AsyncStorageModule) {
      try {
        await AsyncStorageModule.setItem(STORAGE_KEY, JSON.stringify(state));
        return;
      } catch (error) {
        // Native module may be unavailable at runtime; disable and fallback.
        console.warn('[DEVICE_EVENT] AsyncStorage setItem failed, falling back:', error);
        AsyncStorageModule = null;
      }
    }
    if (!writeLocalStorageState(state)) {
      inMemoryFallbackState = state;
    }
  }

  private async loadPersistedFlashState(): Promise<void> {
    try {
      let raw: string | null = null;
      if (AsyncStorageModule) {
        try {
          raw = await AsyncStorageModule.getItem(STORAGE_KEY);
        } catch (error) {
          console.warn('[DEVICE_EVENT] AsyncStorage getItem failed, falling back:', error);
          AsyncStorageModule = null;
        }
      }
      if (!raw) {
        const localState = readLocalStorageState();
        if (localState) {
          raw = JSON.stringify(localState);
        } else if (inMemoryFallbackState) {
          raw = JSON.stringify(inMemoryFallbackState);
        }
      }
      if (!raw) {
        this.storageReady = true;
        return;
      }

      const state = JSON.parse(raw) as PersistedFlashState;
      this.bootCount = (state.bootCount ?? this.bootCount) >>> 0;
      this.pagesWritten = (state.pagesWritten ?? 0) >>> 0;
      this.pagesUnsynced = (state.pagesUnsynced ?? 0) >>> 0;
      this.currentSessionId = (state.currentSessionId ?? 0) >>> 0;
      this.lastSessionDurationMs = (state.lastSessionDurationMs ?? 0) >>> 0;
      this.sessionStartEpoch = (state.lastSessionEpoch ?? 0) >>> 0;
      this.flashPages = Array.isArray(state.unsyncedPageBase64)
        ? state.unsyncedPageBase64.map(base64ToBuffer)
        : [];

      // Keep derived fields coherent
      this.pagesUnsynced = this.flashPages.length;
      this.updateSessionSummaryCharacteristic();
      this.storageReady = true;
      console.log('[DEVICE_EVENT] Persisted flash state loaded:', {
        pagesWritten: this.pagesWritten,
        pagesUnsynced: this.pagesUnsynced,
        restoredPages: this.flashPages.length,
      });
    } catch (error) {
      this.storageReady = true;
      console.warn('[DEVICE_EVENT] Failed to load persisted flash state:', error);
    }
  }

  /**
   * Get device name
   */
  getDeviceName(): string {
    return this.deviceName;
  }

  /**
   * Check if advertising
   */
  isDeviceAdvertising(): boolean {
    return this.isAdvertising;
  }

  /**
   * Check if client is connected
   */
  isDeviceConnected(): boolean {
    return this.isClientConnected;
  }

  /**
   * Start advertising as BLE Peripheral
   */
  async startAdvertising(): Promise<void> {
    try {
      console.warn('🚀 [Lumohs Peripheral] Starting advertising as:', this.deviceName);
      
      if (nativeLumohsPeripheral.isAvailable()) {
        // Use native BLE Peripheral
        console.warn('✅ [Lumohs Peripheral] Native module is available');
        const result = await nativeLumohsPeripheral.startAdvertising();
        console.warn('✅ [Lumohs Peripheral] Native advertising started:', result);
        if (result.deviceName) {
          this.deviceName = result.deviceName;
        }
        this.isAdvertising = true;
        this.emit('advertisingStarted', { deviceName: this.deviceName });
      } else {
        // Fallback: simulation mode
        console.warn('⚠️ [Lumohs Peripheral] Native module NOT available, using simulation mode');
        this.isAdvertising = true;
        this.emit('advertisingStarted', { deviceName: this.deviceName });
      }
      
      return Promise.resolve();
    } catch (error) {
      console.error('❌ [Lumohs Peripheral] Failed to start advertising:', error);
      throw error;
    }
  }

  /**
   * Stop advertising
   */
  async stopAdvertising(): Promise<void> {
    try {
      console.log('[Lumohs Peripheral] Stopping advertising');
      
      if (nativeLumohsPeripheral.isAvailable()) {
        await nativeLumohsPeripheral.stopAdvertising();
      }
      
      this.isAdvertising = false;
      this.emit('advertisingStopped', {});
      
      return Promise.resolve();
    } catch (error) {
      console.error('[Lumohs Peripheral] Failed to stop advertising:', error);
      throw error;
    }
  }

  /**
   * Handle Power Command
   */
  handlePowerCommand(command: number): void {
    console.log('[Lumohs Peripheral] Power command received:', command);
    
    const eventType = command === 1 ? 'POWER_ON' : 'POWER_OFF';
    this.addEventLog(eventType, command);
    
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.EVENT_MARKER, {
      event_type: eventType,
      timestamp_ms: Date.now(),
      value: command,
    });
  }

  /**
   * Handle Light Command
   */
  handleLightCommand(command: number): void {
    console.log('[Lumohs Peripheral] Light command received: 0x' + command.toString(16));
    
    this.lightStatus = command;
    this.addEventLog('LIGHT_CHANGED', command);
    this.recordLightTimelineEvent((command >> 8) & 0xff, command & 0xff);
    
    // Notify Light Status characteristic
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.LIGHT_STATUS, {
      value: command,
      hex: '0x' + command.toString(16).padStart(4, '0'),
    });
    
    // Notify Event Marker
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.EVENT_MARKER, {
      event_type: 'LIGHT_CHANGED',
      timestamp_ms: Date.now(),
      value: command,
    });
  }

  /**
   * Public method: Start Session (called from App.tsx or from BLE client)
   */
  startSession(sessionId?: number, epoch?: number): void {
    if (this.sessionState !== 0) {
      this.stopSession(0x02);
    }

    this.currentSessionId = sessionId || this.currentSessionId + 1;
    this.sessionStartTime = Date.now();
    this.sessionStartEpoch = epoch || Math.floor(Date.now() / 1000);
    this.eventLog = [];
    this.lightTimeline = [];
    this.ackedPageSeqs.clear();
    this.sessionState = 1;
    this.lastSessionDurationMs = 0;
    
    console.log('[DEVICE_EVENT] Session armed:', {
      session_id: this.currentSessionId,
      epoch: this.sessionStartEpoch,
    });
    
    this.addEventLog('SESSION_START', this.currentSessionId);
    
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
      this.sessionInterval = null;
    }
    if (this.sessionActivationTimeout) {
      clearTimeout(this.sessionActivationTimeout);
      this.sessionActivationTimeout = null;
    }
    
    this.updateSessionSummaryCharacteristic();

    this.sessionActivationTimeout = setTimeout(() => {
      this.activateSession();
    }, 2000);
    
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.SESSION_CONTROL, {
      status: 'armed',
      session_id: this.currentSessionId,
    });
  }

  private activateSession(): void {
    if (this.sessionState !== 1) return;

    this.sessionState = 2;
    this.sessionActivationTimeout = null;
    this.updateSessionSummaryCharacteristic();
    console.log('[DEVICE_EVENT] Session active:', { session_id: this.currentSessionId });

    this.sessionInterval = setInterval(() => {
      this.sendSessionTick();
    }, 1000);

    this.sendSessionTick();
  }

  /**
   * Send a single session tick notification (32 bytes binary)
   */
  sendSessionTick(): void {
    if (this.sessionState !== 2) return;

    const elapsed = Date.now() - this.sessionStartTime;
    
    // Simulate pickup and treatment motion after the v4 arming grace period.
    const phase = elapsed / 1000;
    const tiltDeg = 12 + Math.sin(phase * 1.6) * 8 + (Math.random() - 0.5) * 3;
    const tiltDegX10 = Math.round(tiltDeg * 10);
    
    const motionFlag = elapsed > 2000 && Math.random() > 0.12 ? 1 : 0;
    
    const accelX = Math.round(Math.sin(phase * 2.1) * 22 + (Math.random() - 0.5) * 8);
    const accelY = Math.round(Math.cos(phase * 1.7) * 16 + (Math.random() - 0.5) * 8);
    const accelZ = Math.round(-64 + Math.sin(phase * 1.3) * 12 + (Math.random() - 0.5) * 6);
    
    // Build 32-byte binary buffer
    const buffer = createBuffer(32);
    writeUInt32LE(buffer, this.currentSessionId, 0);
    writeUInt32LE(buffer, elapsed, 4);
    writeInt16LE(buffer, tiltDegX10, 8);
    writeUInt8(buffer, this.batteryLevel, 10);
    writeInt8(buffer, accelX, 11);
    writeInt8(buffer, accelY, 12);
    writeInt8(buffer, accelZ, 13);
    writeUInt8(buffer, (this.lightStatus >> 8) & 0xFF, 14); // LED color
    writeUInt8(buffer, motionFlag, 15);
    writeUInt16LE(buffer, this.pagesWritten, 16); // pages_written
    writeUInt16LE(buffer, this.pagesUnsynced, 18); // pages_unsynced
    // bytes 20-31: reserved (zeros)
    
    console.log(`[DEVICE_EVENT] Session Tick: sid=${this.currentSessionId} elapsed=${elapsed}ms battery=${this.batteryLevel}% tilt=${tiltDeg.toFixed(1)}°`);
    
    // Notify with raw binary buffer
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.SESSION_TICK, buffer);
  }

  /**
   * Public method: Stop Session (called from App.tsx or from BLE client)
   */
  stopSession(endReason: number = 0x02): void {
    if (this.sessionState === 0) {
      return;
    }

    if (this.sessionActivationTimeout) {
      clearTimeout(this.sessionActivationTimeout);
      this.sessionActivationTimeout = null;
    }
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
      this.sessionInterval = null;
    }
    
    const duration = Math.max(0, Date.now() - this.sessionStartTime);
    this.lastSessionDurationMs = duration;
    this.sessionState = 0;
    
    console.log('[DEVICE_EVENT] ═══════════════════════════════════════');
    console.log('[DEVICE_EVENT] SESSION END');
    console.log('[DEVICE_EVENT] ═══════════════════════════════════════');
    console.log('[DEVICE_EVENT] Session ID:', this.currentSessionId);
    console.log('[DEVICE_EVENT] Duration:', duration, 'ms (', (duration / 1000).toFixed(1), 's)');
    console.log('[DEVICE_EVENT] Start epoch:', this.sessionStartEpoch);
    console.log('[DEVICE_EVENT] End reason:', endReason, this.getEndReasonName(endReason));
    console.log('[DEVICE_EVENT] Events logged:', this.eventLog.length);
    
    // Calculate average brightness from event log
    const lightEvents = this.eventLog.filter(e => e.event_type === 'LIGHT_CHANGED');
    const avgBrightness = lightEvents.length > 0
      ? Math.floor(lightEvents.reduce((sum, e) => sum + ((e.value || 0) & 0xff), 0) / lightEvents.length)
      : 0;
    console.log('[DEVICE_EVENT] Avg brightness:', avgBrightness);
    console.log('[DEVICE_EVENT] ═══════════════════════════════════════');
    
    this.addEventLog('SESSION_END', this.currentSessionId);

    // Build synthetic flash pages for this session and mark as unsynced
    const pages = this.buildSyntheticFlashPages(duration, endReason);
    this.flashPages = [...this.flashPages, ...pages];
    this.pagesWritten += pages.length;
    this.pagesUnsynced = this.flashPages.length;
    
    // Update Session Summary characteristic (32-byte binary)
    this.updateSessionSummaryCharacteristic();
    void this.savePersistedFlashState();
    
    this.emit('sessionEnded', {
      session_id: this.currentSessionId,
      duration_ms: duration,
      end_reason: endReason,
    });
  }

  /**
   * Get end reason name (PDF §7)
   */
  private getEndReasonName(reason: number): string {
    const reasons: { [key: number]: string } = {
      0x01: 'INACTIVITY',
      0x02: 'APP_CMD',
      0x03: 'USB_PLUG',
      0x04: 'LOW_BATTERY',
      0x05: 'BLE_CMD',
    };
    return reasons[reason] || 'UNKNOWN';
  }

  /**
   * Update Session Summary characteristic with current state (PDF §15 32-byte binary)
   */
  private updateSessionSummaryCharacteristic(): void {
    const buffer = createBuffer(32);
    const durationMs = this.sessionState === 2
      ? Date.now() - this.sessionStartTime
      : this.lastSessionDurationMs;
    const pagesAvailable = Math.max(0, FLASH_CAPACITY_PAGES - this.pagesWritten);
    
    writeUInt32LE(buffer, this.bootCount, 0);
    writeUInt16LE(buffer, this.pagesWritten, 4);
    writeUInt16LE(buffer, pagesAvailable, 6); // pages_available
    writeUInt16LE(buffer, this.pagesUnsynced, 8);
    writeUInt8(buffer, this.sessionState, 10);
    writeUInt32LE(buffer, this.currentSessionId, 11);
    writeUInt32LE(buffer, durationMs, 15);
    writeUInt8(buffer, 0, 19); // debug_mode off
    // 20-31: reserved zeros (already 0 from createBuffer)
    
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.SESSION_SUMMARY, buffer);
  }

  /**
   * Send Button Press Event
   */
  sendButtonPress(buttonId: number): void {
    console.log('[Lumohs Peripheral] Button press:', buttonId);
    
    this.addEventLog('BUTTON_PRESS', buttonId);
    
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.EVENT_MARKER, {
      event_type: 'BUTTON_PRESS',
      timestamp_ms: Date.now(),
      value: buttonId,
    });
  }

  /**
   * Get Battery Level
   */
  getBatteryLevel(): number {
    return this.batteryLevel;
  }

  /**
   * Set Battery Level
   */
  setBatteryLevel(level: number): void {
    this.batteryLevel = Math.max(0, Math.min(100, level));
    console.log(`[DEVICE_EVENT] Battery level changed: ${this.batteryLevel}%`);
    this.notifyCharacteristic(BATTERY_CHARACTERISTICS.BATTERY_LEVEL, {
      level: this.batteryLevel,
    });
    this.emit('batteryLevelChanged', { level: this.batteryLevel });
  }

  /**
   * Simulate tilt and notify
   */
  simulateTilt(tiltDeg: number, inRange: boolean): void {
    console.log(`[DEVICE_EVENT] Tilt simulated: ${tiltDeg}° in_range=${inRange}`);
    
    const tiltDegX10 = Math.round(tiltDeg * 10);
    const buffer = createBuffer(3);
    writeInt16LE(buffer, tiltDegX10, 0);
    writeUInt8(buffer, inRange ? 1 : 0, 2);
    
    // PDF §14: 3 bytes binary [tilt_deg_x10 LE, in_range]
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.TILT_STATUS, buffer);
    
    this.emit('tiltUpdated', { tiltDeg, inRange });
  }

  /**
   * Update light status and notify
   */
  updateLightStatus(color: number, brightness: number): void {
    console.log(`[DEVICE_EVENT] Light status updated: color=${color} brightness=${brightness}`);
    this.lightStatus = (color << 8) | brightness;
    this.recordLightTimelineEvent(color, brightness);
    
    // Encode as 2-byte binary: [color, brightness]
    const buffer = createBuffer(2);
    writeUInt8(buffer, color, 0);
    writeUInt8(buffer, brightness, 1);
    
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.LIGHT_STATUS, buffer);
    
    this.emit('lightStatusChanged', { color, brightness });
  }

  /**
   * Start tilt stream (2Hz)
   */
  private tiltStreamInterval: TimerHandle | null = null;
  private currentTiltDeg: number = 45.0;
  
  startTiltStream(): void {
    if (this.tiltStreamInterval) {
      clearInterval(this.tiltStreamInterval);
    }
    
    console.log('[DEVICE_EVENT] Tilt stream started (2Hz)');
    
    this.tiltStreamInterval = setInterval(() => {
      // Simulate varying tilt
      this.currentTiltDeg += (Math.random() - 0.5) * 5;
      this.currentTiltDeg = Math.max(0, Math.min(90, this.currentTiltDeg));
      const inRange = this.currentTiltDeg >= 40 && this.currentTiltDeg <= 50;
      
      this.simulateTilt(this.currentTiltDeg, inRange);
    }, 500); // 2Hz = 500ms
  }

  stopTiltStream(): void {
    if (this.tiltStreamInterval) {
      clearInterval(this.tiltStreamInterval);
      this.tiltStreamInterval = null;
      console.log('[DEVICE_EVENT] Tilt stream stopped');
    }
  }

  /**
   * Send debug message
   */
  sendDebugMessage(message: string): void {
    console.log(`[DEVICE_EVENT] Debug TX: ${message}`);
    
    // PDF §17: ASCII text notifications (up to MTU-3)
    const bytes = new Uint8Array(message.length);
    for (let i = 0; i < message.length; i++) {
      bytes[i] = message.charCodeAt(i) & 0xff;
    }

    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.DEBUG_TX, bytes);
  }

  /**
   * Get Device Information
   */
  getDeviceInfo(): {
    manufacturer: string;
    model: string;
    hardware: string;
    firmware: string;
    software: string;
    deviceName: string;
  } {
    return {
      manufacturer: DEVICE_INFO_VALUES.MANUFACTURER,
      model: `${DEVICE_INFO_VALUES.MODEL_PREFIX}${this.deviceName.split('-')[1]}`,
      hardware: DEVICE_INFO_VALUES.HARDWARE_REVISION,
      firmware: DEVICE_INFO_VALUES.FIRMWARE_VERSION,
      software: DEVICE_INFO_VALUES.FIRMWARE_VERSION,
      deviceName: this.deviceName,
    };
  }

  /**
   * Get Event Log
   */
  getEventLog(): EventLogEntry[] {
    return [...this.eventLog];
  }

  /**
   * Get Light Status
   */
  getLightStatus(): number {
    return this.lightStatus;
  }

  /**
   * Add event to log
   */
  private addEventLog(eventType: string, value?: number): void {
    const entry: EventLogEntry = {
      timestamp_ms: this.sessionStartTime > 0 ? Date.now() - this.sessionStartTime : Date.now(),
      event_type: eventType,
      value,
    };
    
    this.eventLog.push(entry);
    // NOTE: EVENT_LOG shares UUID with DATA_SYNC in spec.
    // To avoid corrupting DATA_SYNC stream, do NOT notify JSON payloads on that UUID.
  }

  private recordLightTimelineEvent(color: number, brightness: number): void {
    if (this.sessionState === 0 || this.sessionStartTime <= 0) return;

    this.lightTimeline.push({
      deltaMs: Math.max(0, Date.now() - this.sessionStartTime),
      color,
      brightness,
    });
  }

  /**
   * Build PDF §11 512B pages with TLV payload (synthetic)
   */
  private buildSyntheticFlashPages(durationMs: number, endReason: number): Uint8Array[] {
    const sessionId = this.currentSessionId >>> 0;
    const epoch = this.sessionStartEpoch >>> 0;

    const makePage = (pageSeq: number, tlvPayload: Uint8Array, bytesUsed: number, isLast: boolean): Uint8Array => {
      const page = createBuffer(512);
      // magic "NANO" (LE uint32 = 0x4F4E414E)
      writeUInt32LE(page, 0x4F4E414E, 0);
      writeUInt32LE(page, sessionId, 4);
      writeUInt32LE(page, pageSeq >>> 0, 8);
      writeUInt32LE(page, epoch, 12);

      // payload 16..499 (484B)
      for (let i = 0; i < Math.min(484, tlvPayload.length); i++) {
        page[16 + i] = tlvPayload[i];
      }

      // bytes_used at 504 (payload bytes count)
      writeUInt16LE(page, bytesUsed, 504);

      // flags at 506
      writeUInt16LE(page, isLast ? 0x0001 : 0x0000, 506);

      // crc32 over 0..499 written at 500
      const c = crc32(page, 0, 500);
      writeUInt32LE(page, c, 500);

      return page;
    };

    const records: Array<{ deltaMs: number; record: Uint8Array }> = [];

    const makeRecord = (type: number, payload: Uint8Array): Uint8Array => {
      const rec = createBuffer(2 + payload.length);
      writeUInt8(rec, type, 0);
      writeUInt8(rec, payload.length, 1);
      rec.set(payload, 2);
      return rec;
    };

    // ACCEL records at 10Hz (0x01, len 8)
    const sampleCount = Math.max(1, Math.floor(Math.max(durationMs, 100) / 100));
    const cappedSampleCount = Math.min(sampleCount, 1200); // keeps simulator output practical while spanning pages
    for (let i = 0; i < cappedSampleCount; i++) {
      const d = createBuffer(8);
      const deltaMs = Math.min(65535, i * 100);
      writeUInt16LE(d, deltaMs, 0);
      const phase = i / 10;
      const ax = Math.round(Math.sin(phase * 2.1) * 22 + (Math.random() - 0.5) * 8);
      const ay = Math.round(Math.cos(phase * 1.7) * 16 + (Math.random() - 0.5) * 8);
      const az = Math.round(-64 + Math.sin(phase * 1.3) * 12 + (Math.random() - 0.5) * 6);
      writeInt8(d, ax, 2);
      writeInt8(d, ay, 3);
      writeInt8(d, az, 4);
      const rmsX10 = Math.min(255, Math.round(Math.sqrt(ax * ax + ay * ay + az * az) / 6.4));
      writeUInt8(d, rmsX10, 5);
      records.push({ deltaMs, record: makeRecord(0x01, d) });
    }

    // LED records (0x02, len 4): delta_ms + color_idx + brightness.
    this.lightTimeline
      .filter(event => event.deltaMs <= durationMs)
      .forEach(event => {
        const d = createBuffer(4);
        const deltaMs = Math.min(65535, event.deltaMs);
        writeUInt16LE(d, deltaMs, 0);
        writeUInt8(d, event.color, 2);
        writeUInt8(d, event.brightness, 3);
        records.push({ deltaMs, record: makeRecord(0x02, d) });
      });

    // BATTERY records (0x05, len 4), roughly every 60 seconds plus one at session end.
    const batteryRecordDeltas = new Set<number>([Math.min(65535, durationMs)]);
    for (let deltaMs = 60000; deltaMs < durationMs; deltaMs += 60000) {
      batteryRecordDeltas.add(Math.min(65535, deltaMs));
    }
    batteryRecordDeltas.forEach(deltaMs => {
      const d = createBuffer(4);
      writeUInt16LE(d, deltaMs, 0);
      writeUInt8(d, this.batteryLevel, 2);
      writeInt8(d, 25, 3);
      records.push({ deltaMs, record: makeRecord(0x05, d) });
    });

    // BUTTON records (0x06, len 3) for simulated/user button events during session.
    this.eventLog
      .filter(event => event.event_type === 'BUTTON_PRESS')
      .forEach(event => {
        const d = createBuffer(3);
        const deltaMs = Math.min(65535, event.timestamp_ms);
        writeUInt16LE(d, deltaMs, 0);
        writeUInt8(d, 0x01, 2);
        records.push({ deltaMs, record: makeRecord(0x06, d) });
      });

    // SESSION_END record (0xFF, len 5)
    {
      const d = createBuffer(5);
      writeUInt32LE(d, durationMs >>> 0, 0);
      writeUInt8(d, endReason & 0xff, 4);
      records.push({ deltaMs: durationMs, record: makeRecord(0xff, d) });
    }

    records.sort((a, b) => a.deltaMs - b.deltaMs);

    // Pack records into 484B payload pages
    const pages: Uint8Array[] = [];
    let pagePayload = createBuffer(484);
    let pageUsed = 0;
    let pageSeq = 1;

    const flushPage = (isLast: boolean) => {
      pages.push(makePage(pageSeq, pagePayload, pageUsed, isLast));
      pageSeq += 1;
      pagePayload = createBuffer(484);
      pageUsed = 0;
    };

    for (let i = 0; i < records.length; i++) {
      const record = records[i].record;
      if (pageUsed + record.length > 484) {
        flushPage(false);
      }
      pagePayload.set(record, pageUsed);
      pageUsed += record.length;
    }

    flushPage(true);
    return pages;
  }

  private async sendSyncStream(): Promise<void> {
    if (this.syncInProgress) return;
    if (!this.storageReady) {
      await this.loadPersistedFlashState();
    }
    this.syncInProgress = true;

    try {
      const pending = this.pagesUnsynced;
      console.log('[DEVICE_EVENT] SYNC_REQUEST received. pendingPages=', pending);

      if (pending <= 0 || this.flashPages.length === 0) {
        const done = createBuffer(1);
        writeUInt8(done, 0xff, 0);
        this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.DATA_SYNC, done);
        return;
      }

      // Header: [0x00, pending_lo, pending_hi]
      const header = createBuffer(3);
      writeUInt8(header, 0x00, 0);
      writeUInt16LE(header, pending, 1);
      this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.DATA_SYNC, header);
      await delay(10);

      // Stream each 512B page in chunks
      for (let i = 0; i < this.flashPages.length; i++) {
        const page = this.flashPages[i];
        let offset = 0;
        while (offset < page.length) {
          const end = Math.min(page.length, offset + this.syncChunkSize);
          const chunk = page.slice(offset, end);
          this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.DATA_SYNC, chunk);
          offset = end;
          await delay(10);
        }
      }

      // Done marker 0xFF
      const done = createBuffer(1);
      writeUInt8(done, 0xff, 0);
      this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.DATA_SYNC, done);
      void this.savePersistedFlashState();
    } finally {
      this.syncInProgress = false;
    }
  }

  /**
   * Notify characteristic update
   */
  private notifyCharacteristic(characteristicUUID: string, data: any): void {
    const payload = {
      characteristic: characteristicUUID,
      data,
      timestamp: new Date().toISOString(),
    };
    
    console.log('[DEVICE_EVENT] Notify:', characteristicUUID, isBuffer(data) ? `${data.length} bytes` : data);
    
    // Emit to specific characteristic listeners (always)
    this.emit(`characteristic:${characteristicUUID}`, payload);
    
    // Emit to general listeners (always)
    this.emit('characteristicUpdate', payload);
    
    // Update native characteristic if available and connected
    if (nativeLumohsPeripheral.isAvailable() && this.isClientConnected) {
      // Convert data to string for native bridge
      let dataString: string;
      if (isBuffer(data)) {
        dataString = bufferToBase64(data);
      } else {
        dataString = JSON.stringify(data);
      }
      
      // Determine service UUID
      let serviceUUID = GATT_SERVICES.LUMOHS_TELEMETRY;
      if (Object.values(CONTROL_CHARACTERISTICS).includes(characteristicUUID)) {
        serviceUUID = GATT_SERVICES.LUMOHS_CONTROL;
      } else if (characteristicUUID === BATTERY_CHARACTERISTICS.BATTERY_LEVEL) {
        serviceUUID = GATT_SERVICES.BATTERY_SERVICE;
      }
      
      // Only try to update if we have subscribers (clients connected)
      nativeLumohsPeripheral
        .updateCharacteristic(serviceUUID, characteristicUUID, dataString)
        .then(() => {
          console.log('[DEVICE_EVENT] Native characteristic updated successfully');
        })
        .catch((error) => {
          // Don't log error if no subscribers - this is expected
          console.warn('[DEVICE_EVENT] Native update skipped (no subscribers):', error.message);
        });
    }
  }
  
  /**
   * Auto-restart advertising after client disconnects
   */
  private async autoRestartAdvertising(): Promise<void> {
    // Clear any existing reconnect timeout
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    console.warn('🔄 [Lumohs Peripheral] Client disconnected, restarting advertising in 2 seconds...');
    this.emit('waitingForClient', { isWaiting: true });

    this.reconnectTimeout = setTimeout(async () => {
      try {
        if (!this.isClientConnected && !this.isAdvertising) {
          console.warn('🔄 [Lumohs Peripheral] Restarting advertising...');
          await this.startAdvertising();
          console.warn('✅ [Lumohs Peripheral] Advertising restarted successfully');
        }
      } catch (error) {
        console.error('❌ [Lumohs Peripheral] Failed to restart advertising:', error);
        // Retry after another delay
        setTimeout(() => this.autoRestartAdvertising(), 5000);
      }
    }, 2000);
  }

  /**
   * Setup native event listeners
   */
  private setupNativeListeners(): void {
    if (!nativeLumohsPeripheral.isAvailable()) {
      console.warn('⚠️ [Native] Module not available - skipping native listeners');
      return;
    }
    
    console.warn('✅ [Native] Setting up native event listeners');
    
    nativeLumohsPeripheral.addEventListener('onAdvertisingStarted', (data) => {
      console.warn('📡 [Native] Advertising started:', data);
      if (data.deviceName) {
        this.deviceName = data.deviceName;
      }
      this.isAdvertising = true;
      this.emit('advertisingStarted', { deviceName: this.deviceName });
    });

    nativeLumohsPeripheral.addEventListener('onAdvertisingStopped', (data) => {
      console.warn('🛑 [Native] Advertising stopped:', data);
      this.isAdvertising = false;
      this.emit('advertisingStopped', {});
    });
    
    nativeLumohsPeripheral.addEventListener('onDeviceConnected', (data) => {
      console.warn('✅ [Native] Client connected:', data);
      this.isClientConnected = true;
      nativeLumohsPeripheral.setConnectionStatus(true);
      
      // Stop advertising when client connects
      this.isAdvertising = false;
      
      this.emit('clientConnected', { deviceId: data.deviceId });
      this.emit('waitingForClient', { isWaiting: false });
    });

    nativeLumohsPeripheral.addEventListener('onDeviceDisconnected', (data) => {
      console.warn('⚠️ [Native] Client disconnected:', data);
      this.isClientConnected = false;
      nativeLumohsPeripheral.setConnectionStatus(false);
      
      this.emit('clientDisconnected', { deviceId: data.deviceId });
      
      // Auto-restart advertising when client disconnects
      this.autoRestartAdvertising();
    });
    
    nativeLumohsPeripheral.addEventListener('onSubscribed', (data) => {
      console.warn('🔔 [Native] Client subscribed to characteristic:', data);
      this.emit('characteristicSubscribed', data);
    });
    
    nativeLumohsPeripheral.addEventListener('onUnsubscribed', (data) => {
      console.warn('🔕 [Native] Client unsubscribed from characteristic:', data);
      this.emit('characteristicUnsubscribed', data);
    });
    
    nativeLumohsPeripheral.addEventListener('onWriteRequest', (data) => {
      console.log('[DEVICE_EVENT] Write request received:', {
        characteristicUUID: data.characteristicUUID,
        valueLength: data.value ? data.value.length : 0,
      });
      
      // Handle different characteristic writes
      this.handleCharacteristicWrite(data.characteristicUUID, data.value);
      this.emit('writeRequest', data);
    });
  }

  /**
   * Handle characteristic write from client
   */
  private handleCharacteristicWrite(characteristicUUID: string, base64Value: string): void {
    try {
      console.log('[DEVICE_EVENT] Handling write for characteristic:', characteristicUUID);
      
      // Normalize UUID to lowercase for comparison
      const normalizedUUID = characteristicUUID.toLowerCase();
      
      // Decode base64 to buffer
      const binaryString = atob(base64Value);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      
      // Handle Light Command (2 bytes: color, brightness)
      if (normalizedUUID === CONTROL_CHARACTERISTICS.LIGHT_COMMAND.toLowerCase()) {
        if (bytes.length >= 2) {
          const color = bytes[0];
          const brightness = bytes[1];
          console.log('[DEVICE_EVENT] Light Command received:', { color, brightness });
          
          // Update light status
          this.updateLightStatus(color, brightness);
          this.emit('lightCommand', { color, brightness });
        } else {
          console.warn('[DEVICE_EVENT] Invalid Light Command length:', bytes.length);
        }
      }
      
      // Handle Session Control (1+ bytes: command + optional params)
      else if (normalizedUUID === CONTROL_CHARACTERISTICS.SESSION_CONTROL.toLowerCase()) {
        if (bytes.length >= 1) {
          const command = bytes[0];
          console.log('[DEVICE_EVENT] Session Command received:', command, 'bytes:', bytes.length);
          
          if (command === 0x01) { // Start session (9 bytes total)
            if (bytes.length >= 9) {
              const sessionId = bytes[1] | (bytes[2] << 8) | (bytes[3] << 16) | (bytes[4] << 24);
              const epoch = bytes[5] | (bytes[6] << 8) | (bytes[7] << 16) | (bytes[8] << 24);
              console.log('[DEVICE_EVENT] Session START:', { sessionId, epoch });
              this.startSession(sessionId, epoch);
              this.emit('sessionCommand', { command, sessionId, epoch });
            }
          } else if (command === 0x02) { // Stop session
            console.log('[DEVICE_EVENT] Session STOP command from client');
            this.stopSession(0x02); // APP_CMD
            this.emit('sessionCommand', { command });
          } else if (command === 0x10) { // SYNC_REQUEST
            console.log('[DEVICE_EVENT] SYNC_REQUEST (0x10) from client');
            void this.sendSyncStream();
            this.emit('sessionCommand', { command });
          } else if (command === 0x11) { // SYNC_ACK
            if (bytes.length >= 5) {
              const pageSeq =
                bytes[1] | (bytes[2] << 8) | (bytes[3] << 16) | (bytes[4] << 24);
              console.log('[DEVICE_EVENT] SYNC_ACK (0x11) from client:', { pageSeq });
              // Only count a page once; retransmitted/duplicate ACKs are common during testing.
              if (!this.ackedPageSeqs.has(pageSeq)) {
                this.ackedPageSeqs.add(pageSeq);
                if (this.pagesUnsynced > 0) this.pagesUnsynced -= 1;
              }
              this.updateSessionSummaryCharacteristic();
              void this.savePersistedFlashState();
              this.emit('sessionCommand', { command, pageSeq });
            }
          } else if (command === 0x12) { // SYNC_ACK_COMPLETE
            console.log('[DEVICE_EVENT] SYNC_ACK_COMPLETE (0x12) from client');
            // Device clears synced session pages after app confirms safe persistence.
            this.pagesUnsynced = 0;
            this.flashPages = [];
            this.currentSessionId = 0;
            this.sessionStartEpoch = 0;
            this.lastSessionDurationMs = 0;
            this.ackedPageSeqs.clear();
            this.updateSessionSummaryCharacteristic();
            void this.savePersistedFlashState();
            this.emit('sessionCommand', { command });
          }
        }
      }
      
      // Handle Device Config — PDF §13 keyed write (not flash-page TLV)
      else if (normalizedUUID === CONTROL_CHARACTERISTICS.DEVICE_CONFIG.toLowerCase()) {
        console.log('[DEVICE_EVENT] Device Config write received:', bytes.length, 'bytes');
        if (bytes.length < 2) {
          console.warn('[DEVICE_EVENT] Device Config write too short');
          return;
        }
        const key = bytes[0];
        if (key === 0x01) {
          const buzzerMute = bytes[1] !== 0;
          console.log('[DEVICE_EVENT] Config buzzer mute:', buzzerMute);
          this.emit('configWrite', { key: 0x01, buzzerMute });
        } else if (key === 0x02 && bytes.length >= 4) {
          this.emit('configWrite', {
            key: 0x02,
            tiltTargetDeg: bytes[1],
            tiltToleranceDeg: bytes[2],
            tiltGuidanceEn: bytes[3] !== 0,
          });
          console.log('[DEVICE_EVENT] Config tilt:', {
            target: bytes[1],
            tolerance: bytes[2],
            enabled: bytes[3] !== 0,
          });
        } else if (key === 0x03 && bytes.length >= 3) {
          const inactivityMin = bytes[1] | (bytes[2] << 8);
          this.emit('configWrite', { key: 0x03, inactivityMin });
          console.log('[DEVICE_EVENT] Config inactivity min:', inactivityMin);
        } else {
          console.log('[DEVICE_EVENT] Config unknown key or length:', key, bytes.length);
          this.emit('configWrite', { key, rawLength: bytes.length });
        }
      }
      
      // Handle Admin Commands
      else if (normalizedUUID === CONTROL_CHARACTERISTICS.ADMIN_COMMAND.toLowerCase()) {
        if (bytes.length >= 1) {
          const adminCmd = bytes[0];
          console.log('[DEVICE_EVENT] Admin Command received:', adminCmd);
          this.emit('adminCommand', { command: adminCmd });
        }
      }
      
      else {
        console.log('[DEVICE_EVENT] Write to unknown characteristic:', characteristicUUID);
        console.log('[DEVICE_EVENT] Available characteristics:', Object.entries(CONTROL_CHARACTERISTICS));
      }
      
    } catch (error) {
      console.error('[DEVICE_EVENT] Error handling write:', error);
    }
  }

  /**
   * Add event listener
   */
  on(event: string, callback: (data: any) => void): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)?.add(callback);
  }

  /**
   * Remove event listener
   */
  off(event: string, callback: (data: any) => void): void {
    this.listeners.get(event)?.delete(callback);
  }

  /**
   * Emit event
   */
  private emit(event: string, data: any): void {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.forEach(callback => callback(data));
    }
  }

  /**
   * Clean up
   */
  destroy(): void {
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
      this.sessionInterval = null;
    }

    if (this.sessionActivationTimeout) {
      clearTimeout(this.sessionActivationTimeout);
      this.sessionActivationTimeout = null;
    }
    
    if (this.tiltStreamInterval) {
      clearInterval(this.tiltStreamInterval);
      this.tiltStreamInterval = null;
    }
    
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    
    this.listeners.clear();
    
    // Clean up native listeners
    if (nativeLumohsPeripheral.isAvailable()) {
      nativeLumohsPeripheral.removeAllListeners();
    }
  }
}

// Export singleton instance
export const lumohsPeripheral = new LumohsPeripheralService();
export default lumohsPeripheral;
