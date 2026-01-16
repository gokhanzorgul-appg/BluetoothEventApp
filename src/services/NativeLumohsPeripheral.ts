/**
 * Native Lumohs Peripheral Bridge
 * TypeScript interface for native BLE Peripheral modules
 */

import { NativeModules, NativeEventEmitter, Platform } from 'react-native';

const { LumohsPeripheralManager } = NativeModules;

if (!LumohsPeripheralManager) {
  console.error('LumohsPeripheralManager native module not found!');
}

// Create event emitter
const peripheralEventEmitter = LumohsPeripheralManager
  ? new NativeEventEmitter(LumohsPeripheralManager)
  : null;

export interface NativePeripheralEvents {
  onPeripheralStateChange: (data: { state: string }) => void;
  onAdvertisingStarted: (data: { deviceName?: string; error?: string }) => void;
  onAdvertisingStopped: (data: {}) => void;
  onSubscribed: (data: { centralId?: string; characteristicUUID: string }) => void;
  onUnsubscribed: (data: { centralId?: string; characteristicUUID: string }) => void;
  onReadRequest: (data: { characteristicUUID: string }) => void;
  onWriteRequest: (data: { characteristicUUID: string; value: string }) => void;
  onDeviceConnected: (data: { deviceId?: string; status?: number; state?: number }) => void;
  onDeviceDisconnected: (data: { deviceId?: string; status?: number; state?: number }) => void;
}

class NativeLumohsPeripheral {
  private eventSubscriptions: Map<string, any> = new Map();
  private isClientConnected: boolean = false;

  /**
   * Get device name
   */
  async getDeviceName(): Promise<string> {
    if (!LumohsPeripheralManager) {
      throw new Error('Native module not available');
    }
    return await LumohsPeripheralManager.getDeviceName();
  }

  /**
   * Start BLE advertising
   */
  async startAdvertising(): Promise<{ success: boolean; deviceName?: string; message?: string }> {
    if (!LumohsPeripheralManager) {
      throw new Error('Native module not available');
    }
    return await LumohsPeripheralManager.startAdvertising();
  }

  /**
   * Stop BLE advertising
   */
  async stopAdvertising(): Promise<{ success: boolean }> {
    if (!LumohsPeripheralManager) {
      throw new Error('Native module not available');
    }
    return await LumohsPeripheralManager.stopAdvertising();
  }

  /**
   * Check if advertising is active
   */
  async isAdvertisingActive(): Promise<{ isAdvertising: boolean }> {
    if (!LumohsPeripheralManager) {
      throw new Error('Native module not available');
    }
    return await LumohsPeripheralManager.isAdvertisingActive();
  }

  /**
   * Update characteristic value and notify subscribers
   */
  async updateCharacteristic(
    serviceUUID: string,
    characteristicUUID: string,
    value: string
  ): Promise<{ success: boolean }> {
    if (!LumohsPeripheralManager) {
      throw new Error('Native module not available');
    }
    return await LumohsPeripheralManager.updateCharacteristic(
      serviceUUID,
      characteristicUUID,
      value
    );
  }

  /**
   * Add event listener
   */
  addEventListener<K extends keyof NativePeripheralEvents>(
    event: K,
    callback: NativePeripheralEvents[K]
  ): void {
    if (!peripheralEventEmitter) {
      console.warn('Event emitter not available');
      return;
    }

    const subscription = peripheralEventEmitter.addListener(event, callback);
    this.eventSubscriptions.set(event, subscription);
  }

  /**
   * Remove event listener
   */
  removeEventListener(event: keyof NativePeripheralEvents): void {
    const subscription = this.eventSubscriptions.get(event);
    if (subscription) {
      subscription.remove();
      this.eventSubscriptions.delete(event);
    }
  }

  /**
   * Remove all event listeners
   */
  removeAllListeners(): void {
    this.eventSubscriptions.forEach((subscription) => {
      subscription.remove();
    });
    this.eventSubscriptions.clear();
  }

  /**
   * Check if native module is available
   */
  isAvailable(): boolean {
    return !!LumohsPeripheralManager;
  }

  /**
   * Get platform info
   */
  getPlatform(): string {
    return Platform.OS;
  }

  /**
   * Check if client is connected
   */
  isConnected(): boolean {
    return this.isClientConnected;
  }

  /**
   * Set client connection status (internal use)
   */
  setConnectionStatus(connected: boolean): void {
    this.isClientConnected = connected;
  }
}

// Export singleton
export const nativeLumohsPeripheral = new NativeLumohsPeripheral();
export default nativeLumohsPeripheral;
