import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';

interface AdvertisingScreenProps {
  isAdvertising: boolean;
  isWaitingForClient: boolean;
  deviceInfo: {
    deviceName: string;
    manufacturer: string;
    model: string;
    software: string;
  };
  batteryLevel: number;
  eventLog: string[];
  onToggleAdvertising: () => void;
  onSimulateBatteryDrain: () => void;
  onResetBattery: () => void;
}

const AdvertisingScreen: React.FC<AdvertisingScreenProps> = ({
  isAdvertising,
  isWaitingForClient,
  deviceInfo,
  batteryLevel,
  eventLog,
  onToggleAdvertising,
  onSimulateBatteryDrain,
  onResetBattery,
}) => {
  return (
    <ScrollView style={styles.container}>
      {/* Device Information */}
      <Text style={styles.sectionTitle}>Device Information</Text>
      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Name:</Text>
          <Text style={styles.infoValue}>{deviceInfo.deviceName}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Model:</Text>
          <Text style={styles.infoValue}>{deviceInfo.model}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Software:</Text>
          <Text style={styles.infoValue}>{deviceInfo.software}</Text>
        </View>
      </View>

      {/* Advertising Control */}
      <Text style={styles.sectionTitle}>Advertising Control</Text>
      
      <TouchableOpacity
        style={[
          styles.button,
          isAdvertising ? styles.buttonActive : styles.buttonPrimary,
        ]}
        onPress={onToggleAdvertising}>
        <Text style={styles.buttonText}>
          {isAdvertising ? 'Stop Advertising' : 'Start Advertising'}
        </Text>
      </TouchableOpacity>

      {isWaitingForClient && (
        <View style={styles.waitingBanner}>
          <Text style={styles.waitingText}>
            📡 Waiting for client connection...
          </Text>
        </View>
      )}

      {/* Battery Simulation */}
      <Text style={styles.sectionTitle}>Battery Simulation</Text>
      
      <View style={styles.batteryDisplay}>
        <Text style={styles.batteryText}>🔋 {batteryLevel}%</Text>
      </View>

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

      <View style={styles.infoBox}>
        <Text style={styles.infoTitle}>Nasıl Kullanılır</Text>
        <Text style={styles.infoText}>
          1. "Start Advertising" butonuna basın{'\n'}
          2. Client uygulamanızdan bu cihazı tarayın{'\n'}
          3. Cihaz adı: {deviceInfo.deviceName}{'\n'}
          4. Client bağlandığında otomatik olarak Connected ekranına geçeceksiniz
        </Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 12,
    marginTop: 16,
  },
  infoCard: {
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
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#ecf0f1',
  },
  infoLabel: {
    fontSize: 14,
    color: '#7f8c8d',
    fontWeight: '500',
  },
  infoValue: {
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
  buttonPrimary: {
    backgroundColor: '#3498db',
  },
  buttonSuccess: {
    backgroundColor: '#27ae60',
  },
  buttonWarning: {
    backgroundColor: '#f39c12',
  },
  buttonActive: {
    backgroundColor: '#9b59b6',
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
  waitingBanner: {
    backgroundColor: '#3498db',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    alignItems: 'center',
  },
  waitingText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  batteryDisplay: {
    backgroundColor: '#ecf0f1',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 12,
  },
  batteryText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  logContainer: {
    backgroundColor: '#1e1e1e',
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
    minHeight: 100,
    maxHeight: 200,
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
  infoBox: {
    backgroundColor: '#d4edda',
    borderLeftWidth: 4,
    borderLeftColor: '#28a745',
    padding: 16,
    borderRadius: 8,
    marginBottom: 20,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#155724',
    marginBottom: 8,
  },
  infoText: {
    fontSize: 14,
    color: '#155724',
    lineHeight: 22,
  },
});

export default AdvertisingScreen;
