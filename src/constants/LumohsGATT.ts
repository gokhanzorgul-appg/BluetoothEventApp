/**
 * Lumohs BLE GATT Constants
 * Based on: 2025-10-30_Lumohs-BLE_GATT-Overview.pdf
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
};

// Device Information Characteristics
export const DEVICE_INFO_CHARACTERISTICS = {
  MANUFACTURER_NAME: '00002a29-0000-1000-8000-00805f9b34fb',
  MODEL_NUMBER: '00002a24-0000-1000-8000-00805f9b34fb',
  HARDWARE_REVISION: '00002a27-0000-1000-8000-00805f9b34fb',
  FIRMWARE_REVISION: '00002a26-0000-1000-8000-00805f9b34fb',
  SYSTEM_ID: '00002a23-0000-1000-8000-00805f9b34fb',
};

// Battery Service Characteristics
export const BATTERY_CHARACTERISTICS = {
  BATTERY_LEVEL: '00002a19-0000-1000-8000-00805f9b34fb',
};

// Lumohs Control Service Characteristics
export const CONTROL_CHARACTERISTICS = {
  POWER_COMMAND: '25ff2598-b565-4a41-a358-6a8892513a87',
  LIGHT_COMMAND: 'c434a138-ed2c-4c27-a479-c678ef511af8',
  SESSION_CONTROL: 'edee3136-43c1-4e76-9c21-7b88996cf1a3',
  EVENT_MARKER: '5b0197f6-7ea4-4a3b-ae85-847dd004aa79',
  ADMIN_COMMAND: 'a3a7c96d-4379-4da4-88d3-a4bcd20ad091',
};

// Lumohs Telemetry Service Characteristics
export const TELEMETRY_CHARACTERISTICS = {
  LIGHT_STATUS: '55ef8434-2605-4ec1-b0d7-7f7567034501',
  SESSION_TICK: 'da7546ea-2853-4c42-b87c-561d10cb0c02',
  SESSION_SUMMARY: '37d7a1c2-759a-4876-b280-f816a8c0f7be',
  EVENT_LOG: 'bfc16370-e2f1-460a-a774-89cf1a8ebb94',
};

// Device Information Values
export const DEVICE_INFO_VALUES = {
  MANUFACTURER: 'Nano Surgical, Inc.',
  MODEL_PREFIX: 'NLS-',
  HARDWARE_REVISION: 'Rev A',
  FIRMWARE_VERSION: 'v0.0.0',
};

// LED Target IDs
export const LED_TARGETS = {
  ALL_OFF: 0x00,
  RED: 0x01,
  GREEN: 0x02,
  BLUE: 0x03,
  WHITE: 0x04,
};

// Event Types
export const EVENT_TYPES = {
  BUTTON_PRESS: 'BUTTON_PRESS',
  POWER_ON: 'POWER_ON',
  POWER_OFF: 'POWER_OFF',
  SESSION_START: 'SESSION_START',
  SESSION_END: 'SESSION_END',
  LIGHT_CHANGED: 'LIGHT_CHANGED',
};

// Light Command Helper
export const createLightCommand = (target: number, brightness: number): number => {
  // brightness: 0-100
  const brightnessHex = Math.max(0, Math.min(100, Math.floor(brightness)));
  return (target << 8) | brightnessHex;
};

// Parse Light Command
export const parseLightCommand = (command: number): { target: number; brightness: number } => {
  const target = (command >> 8) & 0xff;
  const brightness = command & 0xff;
  return { target, brightness };
};

// Get LED Target Name
export const getLEDTargetName = (target: number): string => {
  switch (target) {
    case LED_TARGETS.ALL_OFF:
      return 'All LEDs Off';
    case LED_TARGETS.RED:
      return 'Red';
    case LED_TARGETS.GREEN:
      return 'Green';
    case LED_TARGETS.BLUE:
      return 'Blue';
    case LED_TARGETS.WHITE:
      return 'White';
    default:
      return 'Unknown';
  }
};

// Session Summary Type
export interface SessionSummary {
  session_id: number;
  duration_ms: number;
  avg_brightness: number;
  events_logged: number;
  completed: boolean;
}

// Event Log Entry Type
export interface EventLogEntry {
  timestamp_ms: number;
  event_type: string;
  value?: number;
}

// Session Tick Type
export interface SessionTick {
  elapsed_ms: number;
  session_id: number;
}
