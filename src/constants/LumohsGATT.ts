/**
 * Lumohs BLE GATT Constants - PDF v4 Compliant
 * Complete UUID reference for Lumohs handheld device
 */

// Device Information
export const DEVICE_NAME_PREFIX = 'Lumohs-';
export const BLE_VERSION = '5.0';

// Standard Services UUIDs
export const GATT_SERVICES = {
  GENERIC_ACCESS: '00001800-0000-1000-8000-00805f9b34fb',
  DEVICE_INFORMATION: '0000180a-0000-1000-8000-00805f9b34fb',
  BATTERY_SERVICE: '0000180f-0000-1000-8000-00805f9b34fb',
  LUMOHS_CONTROL: '5a68a1ce-576d-4c22-97ae-ea4fce3cdeab',
  LUMOHS_TELEMETRY: 'e68dceaf-7700-4210-98d9-a9b39c94792d',
  OTA_SERVICE: '1d14d6ee-fd63-4fa1-bfa4-8f47b42119f0',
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

// Lumohs Control Characteristics
export const CONTROL_CHARACTERISTICS = {
  LIGHT_COMMAND: 'c434a138-ed2c-4c27-a479-c678ef511af8',
  SESSION_CONTROL: 'edee3136-43c1-4e76-9c21-7b88996cf1a3',
  ADMIN_COMMAND: 'a3a7c96d-4379-4da4-88d3-a4bcd20ad091',
  DEVICE_CONFIG: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  EVENT_MARKER: '5b0197f6-7ea4-4a3b-ae85-847dd004aa79',
};

// Lumohs Telemetry Characteristics
export const TELEMETRY_CHARACTERISTICS = {
  LIGHT_STATUS: '55ef8434-2605-4ec1-b0d7-7f7567034501',
  SESSION_TICK: 'da7546ea-2853-4c42-b87c-561d10cb0c02',
  SESSION_SUMMARY: '37d7a1c2-759a-4876-b280-f816a8c0f7be',
  DATA_SYNC: 'bfc16370-e2f1-460a-a774-89cf1a8ebb94',
  TILT_STATUS: 'e4b5c6d7-8f9a-0b1c-2d3e-4f5a6b7c8d9e',
  DEBUG_TX: 'd3a2f5e8-7b4c-4f1a-9e6d-8c2b1a0f3e5d',
  EVENT_LOG: 'bfc16370-e2f1-460a-a774-89cf1a8ebb94',
};

// OTA Characteristic
export const OTA_CHARACTERISTICS = {
  OTA_CONTROL: 'f7bf3564-fb6d-4e53-88a4-5e37e0326063',
};

// Device Information Values
export const DEVICE_INFO_VALUES = {
  MANUFACTURER: 'Nano Surgical, Inc.',
  MODEL_PREFIX: 'NLS-',
  HARDWARE_REVISION: 'Rev A',
  SOFTWARE_VERSION: 'v1.0.0',
  FIRMWARE_VERSION: '2.0.0',
};

// LED Color Index (Light Command)
export const LED_COLOR = {
  OFF: 0x00,
  WHITE: 0x01,
  RED: 0x02,
  GREEN: 0x03,
  BLUE: 0x04,
};

// Session Control Commands
export const SESSION_COMMANDS = {
  SESSION_START: 0x01,
  SESSION_STOP: 0x02,
  SYNC_REQUEST: 0x10,
  SYNC_ACK: 0x11,
  SYNC_ACK_COMPLETE: 0x12,
};

// Session States
export const SESSION_STATES = {
  IDLE: 0,
  ARMED: 1,
  ACTIVE: 2,
};

// Admin Commands
export const ADMIN_COMMANDS = {
  DIAGNOSTICS: 0x01,
  CLEAR_FLASH: 0x02,
  ENABLE_DEBUG: 0x03,
  DISABLE_DEBUG: 0x04,
  RTT_DUMP: 0x05,
  FORMAT_LOG: 0x06,
  REBOOT_OTA: 0xfd,
};

// Device Config Keys
export const CONFIG_KEYS = {
  BUZZER_MUTE: 0x01,
  TILT_GUIDANCE: 0x02,
  INACTIVITY_TIMEOUT: 0x03,
};

// TLV Record Types
export const TLV_TYPES = {
  ACCEL: 0x01,
  LED: 0x02,
  BATTERY: 0x05,
  BUTTON: 0x06,
  DEBUG: 0xfe,
  SESSION_END: 0xff,
};

// Session End Reasons
export const SESSION_END_REASONS = {
  INACTIVITY: 0x01,
  APP_CMD: 0x02,
  USB_PLUG: 0x03,
  LOW_BATTERY: 0x04,
  BLE_CMD: 0x05,
};

// TypeScript Types
export interface SessionTick {
  session_id: number;
  elapsed_ms: number;
  tilt_deg_x10: number;
  battery_pct: number;
  accel_x: number;
  accel_y: number;
  accel_z: number;
  led_color: number;
  motion_flag: number;
  pages_written: number;
  pages_unsynced: number;
}

export interface TiltStatus {
  tilt_deg_x10: number;
  in_range: number;
}

export interface LightStatus {
  color: number;
  brightness: number;
}

export interface SessionSummary {
  boot_count: number;
  pages_written: number;
  pages_available: number;
  pages_unsynced: number;
  session_state: number;
  session_id: number;
  duration_ms: number;
  debug_mode: number;
}

export interface DeviceConfig {
  buzzer_mute: number;
  tilt_target_deg: number;
  tilt_tolerance_deg: number;
  tilt_guidance_en: number;
  inactivity_min: number;
}

export interface EventLogEntry {
  timestamp_ms: number;
  event_type: string;
  value?: number;
}
