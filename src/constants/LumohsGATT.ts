/**
 * Simple BLE GATT Constants
 * Provides basic device information via BLE
 */

// Device Information
export const DEVICE_NAME_PREFIX = 'Lumohs-';
export const BLE_VERSION = '5.0';

// Standard Services UUIDs
export const GATT_SERVICES = {
  GENERIC_ACCESS: '00001800-0000-1000-8000-00805f9b34fb',
  DEVICE_INFORMATION: '0000180a-0000-1000-8000-00805f9b34fb',
  BATTERY_SERVICE: '0000180f-0000-1000-8000-00805f9b34fb',
};

// Device Information Characteristics
export const DEVICE_INFO_CHARACTERISTICS = {
  MANUFACTURER_NAME: '00002a29-0000-1000-8000-00805f9b34fb',
  MODEL_NUMBER: '00002a24-0000-1000-8000-00805f9b34fb',
  HARDWARE_REVISION: '00002a27-0000-1000-8000-00805f9b34fb',
  SOFTWARE_REVISION: '00002a28-0000-1000-8000-00805f9b34fb',
};

// Battery Service Characteristics
export const BATTERY_CHARACTERISTICS = {
  BATTERY_LEVEL: '00002a19-0000-1000-8000-00805f9b34fb',
};

// Device Information Values
export const DEVICE_INFO_VALUES = {
  MANUFACTURER: 'Nano Surgical, Inc.',
  MODEL_PREFIX: 'NLS-',
  HARDWARE_REVISION: 'Rev A',
  SOFTWARE_VERSION: 'v1.0.0',
};
