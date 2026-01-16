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

class LumohsPeripheralService {
  private deviceName: string;
  private isAdvertising: boolean = false;
  private isClientConnected: boolean = false;
  private batteryLevel: number = 100;
  private currentSessionId: number = 0;
  private sessionStartTime: number = 0;
  private eventLog: EventLogEntry[] = [];
  private lightStatus: number = 0x0000; // All LEDs off by default
  private sessionInterval: NodeJS.Timeout | null = null;
  private reconnectTimeout: NodeJS.Timeout | null = null;

  // Event listeners for characteristic updates
  private listeners: Map<string, Set<(data: any) => void>> = new Map();

  constructor() {
    // Generate device name with last 2 bytes of MAC (simulated)
    const randomHex = Math.floor(Math.random() * 0xffff)
      .toString(16)
      .toUpperCase()
      .padStart(4, '0');
    this.deviceName = `${DEVICE_NAME_PREFIX}${randomHex}`;
    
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
   * Start Session
   */
  startSession(): void {
    this.currentSessionId++;
    this.sessionStartTime = Date.now();
    this.eventLog = [];
    
    console.log('[Lumohs Peripheral] Session started:', this.currentSessionId);
    
    this.addEventLog('SESSION_START', this.currentSessionId);
    
    // Start session tick notifications (every second)
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
    }
    
    this.sessionInterval = setInterval(() => {
      const elapsed = Date.now() - this.sessionStartTime;
      const tick: SessionTick = {
        elapsed_ms: elapsed,
        session_id: this.currentSessionId,
      };
      
      this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.SESSION_TICK, tick);
    }, 1000);
    
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.SESSION_CONTROL, {
      status: 'started',
      session_id: this.currentSessionId,
    });
  }

  /**
   * Stop Session
   */
  stopSession(): void {
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
      this.sessionInterval = null;
    }
    
    const duration = Date.now() - this.sessionStartTime;
    
    console.log('[Lumohs Peripheral] Session stopped:', this.currentSessionId);
    
    this.addEventLog('SESSION_END', this.currentSessionId);
    
    // Calculate average brightness from event log
    const lightEvents = this.eventLog.filter(e => e.event_type === 'LIGHT_CHANGED');
    const avgBrightness = lightEvents.length > 0
      ? Math.floor(lightEvents.reduce((sum, e) => sum + ((e.value || 0) & 0xff), 0) / lightEvents.length)
      : 0;
    
    const summary: SessionSummary = {
      session_id: this.currentSessionId,
      duration_ms: duration,
      avg_brightness: avgBrightness,
      events_logged: this.eventLog.length,
      completed: true,
    };
    
    this.notifyCharacteristic(TELEMETRY_CHARACTERISTICS.SESSION_SUMMARY, summary);
    this.notifyCharacteristic(CONTROL_CHARACTERISTICS.SESSION_CONTROL, {
      status: 'stopped',
      session_id: this.currentSessionId,
    });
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
    console.warn(`🔋 [Lumohs Peripheral] Setting battery level to ${this.batteryLevel}%`);
    this.notifyCharacteristic(BATTERY_CHARACTERISTICS.BATTERY_LEVEL, {
      level: this.batteryLevel,
    });
  }

  /**
   * Get Device Information
   */
  getDeviceInfo() {
    return {
      manufacturer: DEVICE_INFO_VALUES.MANUFACTURER,
      model: `${DEVICE_INFO_VALUES.MODEL_PREFIX}${this.deviceName.split('-')[1]}`,
      hardware: DEVICE_INFO_VALUES.HARDWARE_REVISION,
      firmware: DEVICE_INFO_VALUES.FIRMWARE_VERSION,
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
    
    console.log('[Lumohs Peripheral] Notify:', characteristicUUID, data);
    
    // Emit to specific characteristic listeners (always)
    this.emit(`characteristic:${characteristicUUID}`, payload);
    
    // Emit to general listeners (always)
    this.emit('characteristicUpdate', payload);
    
    // Update native characteristic if available and advertising
    if (nativeLumohsPeripheral.isAvailable() && this.isAdvertising) {
      const dataString = JSON.stringify(data);
      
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
          console.log('[Lumohs Peripheral] Native characteristic updated successfully');
        })
        .catch((error) => {
          // Don't log error if no subscribers - this is expected
          console.warn('[Lumohs Peripheral] Native update skipped (no subscribers):', error.message);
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
      console.warn('✍️ [Native] Write request:', data);
      this.emit('writeRequest', data);
      // Handle write requests from clients
    });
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
