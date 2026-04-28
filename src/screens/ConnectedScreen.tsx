import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
} from 'react-native';

export interface ConnectedScreenProps {
  deviceInfo: {
    deviceName: string;
    manufacturer: string;
  };
  batteryLevel: number;
  lightStatus: { color: number; brightness: number };
  tiltStatus: { tilt_deg: number; in_range: boolean } | null;
  sessionActive: boolean;
  buzzerMuted: boolean;
  eventLog: string[];
  onSimulateBatteryDrain: () => void;
  onResetBattery: () => void;
  onUpdateLight: (color: number, brightness: number) => void;
  onUpdateTilt: (tiltDeg: number, inRange: boolean) => void;
  onStartSessionTick: () => void;
  onStopSessionTick: () => void;
  onSendSingleSessionTick: () => void;
  onStartTiltStream: () => void;
  onStopTiltStream: () => void;
  onSendDebugMessage: (message: string) => void;
}

const ConnectedScreen = ({
  deviceInfo,
  batteryLevel,
  lightStatus,
  tiltStatus,
  sessionActive,
  buzzerMuted,
  eventLog,
  onSimulateBatteryDrain,
  onResetBattery,
  onUpdateLight,
  onUpdateTilt,
  onStartSessionTick,
  onStopSessionTick,
  onSendSingleSessionTick,
  onStartTiltStream,
  onStopTiltStream,
  onSendDebugMessage,
}: ConnectedScreenProps): React.ReactElement => {
  const [debugMessage, setDebugMessage] = useState('');

  const colorNames = ['Off', 'White', 'Red', 'Green', 'Blue'];

  return (
    <ScrollView style={styles.container}>
      {/* Connection Status */}
      <View style={styles.statusBanner}>
        <Text style={styles.statusText}>✅ Client Connected</Text>
        <Text style={styles.statusSubtext}>{deviceInfo.deviceName}</Text>
      </View>

      {/* Current State Display */}
      <Text style={styles.sectionTitle}>Current State</Text>
      <View style={styles.stateCard}>
        <View style={styles.stateRow}>
          <Text style={styles.stateLabel}>Battery:</Text>
          <Text style={styles.stateValue}>🔋 {batteryLevel}%</Text>
        </View>
        <View style={styles.stateRow}>
          <Text style={styles.stateLabel}>Light:</Text>
          <Text style={styles.stateValue}>
            {colorNames[lightStatus.color]} @ {lightStatus.brightness}%
          </Text>
        </View>
        {tiltStatus && (
          <View style={styles.stateRow}>
            <Text style={styles.stateLabel}>Tilt:</Text>
            <Text style={styles.stateValue}>
              {tiltStatus.tilt_deg.toFixed(1)}° {tiltStatus.in_range ? '✓' : '✗'}
            </Text>
          </View>
        )}
        <View style={styles.stateRow}>
          <Text style={styles.stateLabel}>Session:</Text>
          <Text style={styles.stateValue}>
            {sessionActive ? '🟢 Active' : '⚪ Idle'}
          </Text>
        </View>
        <View style={styles.stateRow}>
          <Text style={styles.stateLabel}>Buzzer:</Text>
          <Text style={styles.stateValue}>
            {buzzerMuted ? '🔕 Muted' : '🔔 Unmuted'}
          </Text>
        </View>
      </View>

      {/* Battery Controls */}
      <Text style={styles.sectionTitle}>Battery Simulation</Text>
      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall, styles.buttonWarning]}
          onPress={onSimulateBatteryDrain}>
          <Text style={styles.buttonText}>Drain -10%</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall, styles.buttonSuccess]}
          onPress={onResetBattery}>
          <Text style={styles.buttonText}>Reset 60%</Text>
        </TouchableOpacity>
      </View>

      {/* Light Controls */}
      <Text style={styles.sectionTitle}>Light Controls</Text>
      <View style={styles.lightGrid}>
        <TouchableOpacity
          style={[styles.lightButton, { backgroundColor: '#95a5a6' }]}
          onPress={() => onUpdateLight(0, 0)}>
          <Text style={styles.lightButtonText}>Off</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.lightButton, { backgroundColor: '#ecf0f1' }]}
          onPress={() => onUpdateLight(1, 100)}>
          <Text style={[styles.lightButtonText, { color: '#2c3e50' }]}>White</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.lightButton, { backgroundColor: '#e74c3c' }]}
          onPress={() => onUpdateLight(2, 80)}>
          <Text style={styles.lightButtonText}>Red</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.lightButton, { backgroundColor: '#2ecc71' }]}
          onPress={() => onUpdateLight(3, 80)}>
          <Text style={styles.lightButtonText}>Green</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.lightButton, { backgroundColor: '#3498db' }]}
          onPress={() => onUpdateLight(4, 80)}>
          <Text style={styles.lightButtonText}>Blue</Text>
        </TouchableOpacity>
      </View>

      {/* Tilt Controls */}
      <Text style={styles.sectionTitle}>Tilt Simulation</Text>
      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall]}
          onPress={() => onUpdateTilt(12.5, false)}>
          <Text style={styles.buttonText}>12.5° Out</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall, styles.buttonSuccess]}
          onPress={() => onUpdateTilt(45.0, true)}>
          <Text style={styles.buttonText}>45.0° In</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall]}
          onPress={onStartTiltStream}>
          <Text style={styles.buttonText}>Start 2Hz</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall, styles.buttonWarning]}
          onPress={onStopTiltStream}>
          <Text style={styles.buttonText}>Stop Stream</Text>
        </TouchableOpacity>
      </View>

      {/* Session Controls */}
      <Text style={styles.sectionTitle}>Session Tick (1Hz Auto)</Text>
      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall, styles.buttonSuccess]}
          onPress={onStartSessionTick}
          disabled={sessionActive}>
          <Text style={styles.buttonText}>Start Auto</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, styles.buttonSmall, styles.buttonWarning]}
          onPress={onStopSessionTick}
          disabled={!sessionActive}>
          <Text style={styles.buttonText}>Stop Auto</Text>
        </TouchableOpacity>
      </View>

      {/* Manual Session Tick */}
      <TouchableOpacity
        style={[styles.button, styles.buttonPrimary, styles.sessionTickButton]}
        onPress={onSendSingleSessionTick}>
        <Text style={styles.buttonText}>🔥 Send Session Tick (Manual)</Text>
      </TouchableOpacity>

      {/* Debug Message */}
      <Text style={styles.sectionTitle}>Debug TX</Text>
      <View style={styles.debugRow}>
        <TextInput
          style={styles.debugInput}
          placeholder="Enter debug message"
          value={debugMessage}
          onChangeText={setDebugMessage}
        />
        <TouchableOpacity
          style={[styles.button, styles.debugSendButton]}
          onPress={() => {
            if (debugMessage) {
              onSendDebugMessage(debugMessage);
              setDebugMessage('');
            }
          }}>
          <Text style={styles.buttonText}>Send</Text>
        </TouchableOpacity>
      </View>

      {/* Event Log */}
      <Text style={styles.sectionTitle}>Event Log</Text>
      <View style={styles.logContainer}>
        {eventLog.length === 0 ? (
          <Text style={styles.logEmpty}>No events yet</Text>
        ) : (
          eventLog.map((log, index) => (
            <Text key={index} style={styles.logText}>
              {log}
            </Text>
          ))
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    backgroundColor: '#ecf0f1',
  },
  statusBanner: {
    backgroundColor: '#27ae60',
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
    alignItems: 'center',
  },
  statusText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  statusSubtext: {
    color: '#ffffff',
    fontSize: 14,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 12,
    marginTop: 16,
  },
  stateCard: {
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  stateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#ecf0f1',
  },
  stateLabel: {
    fontSize: 14,
    color: '#7f8c8d',
    fontWeight: '500',
  },
  stateValue: {
    fontSize: 14,
    color: '#2c3e50',
    fontWeight: '600',
  },
  button: {
    backgroundColor: '#3498db',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    alignItems: 'center',
  },
  buttonSuccess: {
    backgroundColor: '#27ae60',
  },
  buttonWarning: {
    backgroundColor: '#f39c12',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  buttonSmall: {
    flex: 1,
    padding: 12,
  },
  buttonPrimary: {
    backgroundColor: '#3498db',
  },
  sessionTickButton: {
    marginBottom: 16,
  },
  lightGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  lightButton: {
    flex: 0,
    width: '30%',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  lightButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  debugRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  debugInput: {
    flex: 1,
    backgroundColor: '#ffffff',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#bdc3c7',
  },
  debugSendButton: {
    width: 80,
    padding: 12,
  },
  logContainer: {
    backgroundColor: '#1e1e1e',
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
    minHeight: 150,
    maxHeight: 300,
  },
  logText: {
    color: '#00ff00',
    fontFamily: 'monospace',
    fontSize: 11,
    marginBottom: 4,
  },
  logEmpty: {
    color: '#757575',
    textAlign: 'center',
    marginTop: 20,
    fontStyle: 'italic',
  },
});

export default ConnectedScreen;
