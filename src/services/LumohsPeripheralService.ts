/**
 * Lumohs BLE Peripheral Service
 * Manages BLE Peripheral functionality for Lumohs device simulation
 */

import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import {
  GATT_SERVICES,
  CONTROL_CHARACTERISTICS,
  TELEMETRY_CHARACTERISTICS,
  BATTERY_CHARACTERISTICS,
  DEVICE_INFO_CHARACTERISTICS,
  DEVICE_INFO_VALUES,
  DEVICE_NAME_PREFIX,
  SessionSummary,
  EventLogEntry,
  SessionTick,
} from '../constants/LumohsGATT';
import nativeLumohsPeripheral from './NativeLumohsPeripheral';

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
  private sessionInterval: NodeJS.Timeout | null = null;
  private reconnectTimeout: NodeJS.Timeout | null = null;
  private bootCount: number = 0;
  private pagesWritten: number = 0;
  private pagesUnsynced: number = 0;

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
    this.currentSessionId = sessionId || this.currentSessionId + 1;
    this.sessionStartTime = Date.now();
    this.sessionStartEpoch = epoch || Math.floor(Date.now() / 1000);
    this.eventLog = [];
    
    console.log('[DEVICE_EVENT] Session started:', {
      session_id: this.currentSessionId,
      epoch: this.sessionStartEpoch,
    });
    
    this.addEventLog('SESSION_START', this.currentSessionId);
    
    // Start session tick notifications (every second)
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
    }
    
    this.sessionInterval = setInterval(() => {
      this.sendSessionTick();
    }, 1000);
    
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.SESSION_CONTROL, {
      status: 'started',
      session_id: this.currentSessionId,
    });
  }

  /**
   * Send a single session tick notification (32 bytes binary)
   */
  sendSessionTick(): void {
    const elapsed = Date.now() - this.sessionStartTime;
    
    // Simulate varying tilt
    const tiltDeg = 40 + (Math.random() - 0.5) * 10;
    const tiltDegX10 = Math.round(tiltDeg * 10);
    
    // Simulate motion
    const motionFlag = Math.random() > 0.3 ? 1 : 0;
    
    // Simulate accel (g * 64)
    const accelX = Math.round((Math.random() - 0.5) * 64);
    const accelY = Math.round((Math.random() - 0.5) * 64);
    const accelZ = Math.round(-64 + Math.random() * 20);
    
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
    writeUInt16LE(buffer, 0, 16); // pages_written
    writeUInt16LE(buffer, 0, 18); // pages_unsynced
    // bytes 20-31: reserved (zeros)
    
    console.log(`[DEVICE_EVENT] Session Tick: sid=${this.currentSessionId} elapsed=${elapsed}ms battery=${this.batteryLevel}% tilt=${tiltDeg.toFixed(1)}°`);
    
    // Notify with raw binary buffer
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.SESSION_TICK, buffer);
  }

  /**
   * Public method: Stop Session (called from App.tsx or from BLE client)
   */
  stopSession(endReason: number = 0x02): void {
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
      this.sessionInterval = null;
    }
    
    const duration = Date.now() - this.sessionStartTime;
    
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
    
    // Update Session Summary characteristic (32-byte binary)
    this.updateSessionSummaryCharacteristic();
    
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
    const sessionState = this.sessionInterval ? 2 : 0; // 0=IDLE, 2=ACTIVE
    const durationMs = this.sessionInterval ? Date.now() - this.sessionStartTime : 0;
    
    writeUInt32LE(buffer, this.bootCount, 0);
    writeUInt16LE(buffer, this.pagesWritten, 4);
    writeUInt16LE(buffer, 1904 - this.pagesWritten, 6); // pages_available (total ~1904)
    writeUInt16LE(buffer, this.pagesUnsynced, 8);
    writeUInt8(buffer, sessionState, 10);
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
    
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.TILT_STATUS, {
      tilt_deg: tiltDeg,
      tilt_deg_x10: tiltDegX10,
      in_range: inRange,
    });
    
    this.emit('tiltUpdated', { tiltDeg, inRange });
  }

  /**
   * Update light status and notify
   */
  updateLightStatus(color: number, brightness: number): void {
    console.log(`[DEVICE_EVENT] Light status updated: color=${color} brightness=${brightness}`);
    this.lightStatus = (color << 8) | brightness;
    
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
  private tiltStreamInterval: NodeJS.Timeout | null = null;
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
    
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.DEBUG_TX, {
      message,
      timestamp: Date.now(),
    });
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
    
    // Notify Event Log characteristic
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.EVENT_LOG, entry);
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
