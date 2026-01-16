/**
 * Simple BLE Peripheral
 * Broadcasts device name, battery level, and software version
 * @format
 */

import React, { useState, useEffect } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Alert,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import lumohsPeripheral from './src/services/LumohsPeripheralService';

function App(): React.JSX.Element {
  const [isAdvertising, setIsAdvertising] = useState<boolean>(false);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isWaitingForClient, setIsWaitingForClient] = useState<boolean>(false);
  const [batteryLevel, setBatteryLevel] = useState<number>(100);
  const [deviceInfo, setDeviceInfo] = useState(lumohsPeripheral.getDeviceInfo());
  const [eventLog, setEventLog] = useState<string[]>([]);

  useEffect(() => {
    console.log('[App] Initializing BLE Peripheral');
    requestPermissions();
    setupListeners();
    
    const deviceInfo = lumohsPeripheral.getDeviceInfo();
    console.log('[App] Device ready:', deviceInfo.deviceName);
    addLog(`Device ready: ${deviceInfo.deviceName}`);

    return () => {
      console.log('[App] Cleaning up...');
      lumohsPeripheral.destroy();
    };
  }, []);

  const requestPermissions = async () => {
    try {
      if (Platform.OS === 'android') {
        if (Platform.Version >= 31) {
          const granted = await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          ]);

          const allGranted = Object.values(granted).every(
            (status) => status === PermissionsAndroid.RESULTS.GRANTED
          );

          if (!allGranted) {
            Alert.alert('İzin Hatası', 'Bluetooth kullanımı için gerekli izinler verilmedi.');
          }
        }
      }
      console.log('[App] Permissions requested');
    } catch (error) {
      console.error('[App] Permission request error:', error);
      Alert.alert('Permission Error', String(error));
    }
  };

  const setupListeners = () => {
    try {
      lumohsPeripheral.on('advertisingStarted', (data) => {
        console.log('[App] Advertising started:', data);
        setIsAdvertising(true);
        setIsWaitingForClient(true);
        addLog(`📡 Yayın başlatıldı - Client bekleniyor...`);
      });

      lumohsPeripheral.on('advertisingStopped', () => {
        console.log('[App] Advertising stopped');
        setIsAdvertising(false);
        setIsWaitingForClient(false);
        addLog(`🛑 Yayın durduruldu`);
      });

      lumohsPeripheral.on('clientConnected', (data) => {
        console.log('[App] Client connected:', data);
        setIsConnected(true);
        setIsAdvertising(false);
        setIsWaitingForClient(false);
        addLog(`✅ Client bağlandı!`);
      });

      lumohsPeripheral.on('clientDisconnected', (data) => {
        console.log('[App] Client disconnected:', data);
        setIsConnected(false);
        addLog(`⚠️ Client bağlantısı koptu`);
      });

      lumohsPeripheral.on('waitingForClient', (data) => {
        console.log('[App] Waiting for client:', data);
        setIsWaitingForClient(data.isWaiting);
        if (data.isWaiting) {
          addLog(`🔄 Yeniden bağlantı için hazırlanıyor...`);
        }
      });

      lumohsPeripheral.on('batteryLevelChanged', (data) => {
        addLog(`🔋 Batarya: ${data.level}%`);
      });
      
      console.log('[App] Event listeners setup complete');
    } catch (error) {
      console.error('[App] Setup listeners error:', error);
      throw error;
    }
  };

  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString('tr-TR');
    const logMessage = `[${timestamp}] ${message}`;
    setEventLog((prev) => [logMessage, ...prev].slice(0, 15));
  };

  const toggleAdvertising = async () => {
    try {
      if (isAdvertising) {
        addLog('Stopping advertising...');
        await lumohsPeripheral.stopAdvertising();
        addLog('Advertising stopped');
      } else {
        addLog('Starting advertising...');
        await lumohsPeripheral.startAdvertising();
        const deviceInfo = lumohsPeripheral.getDeviceInfo();
        addLog(`Advertising started: ${deviceInfo.deviceName}`);
      }
    } catch (error: any) {
      console.log("CATCH E DUSTU", error.message)
      const errorMsg = error?.message || String(error);
      addLog(`Error: ${errorMsg}`);
      Alert.alert('Error', 'Failed to change advertising state: ' + errorMsg);
      console.error('[App] Advertising error:', error);
    }
  };

  const simulateBatteryDrain = async () => {
    try {
      const newLevel = Math.max(0, batteryLevel - 10);
      console.log(`[App] Draining battery: ${batteryLevel}% → ${newLevel}%`);
      setBatteryLevel(newLevel);
      await lumohsPeripheral.setBatteryLevel(newLevel);
      addLog(`Battery drained to ${newLevel}%`);
    } catch (error: any) {
      const errorMsg = error?.message || String(error);
      console.error('[App] Battery drain error:', error);
      Alert.alert('Battery Drain Error', errorMsg);
      addLog(`ERROR: Battery drain failed - ${errorMsg}`);
    }
  };

  const resetBattery = async () => {
    try {
      console.log(`[App] Resetting battery: ${batteryLevel}% → 100%`);
      setBatteryLevel(100);
      await lumohsPeripheral.setBatteryLevel(100);
      addLog('Battery reset to 100%');
    } catch (error: any) {
      const errorMsg = error?.message || String(error);
      console.error('[App] Battery reset error:', error);
      Alert.alert('Battery Reset Error', errorMsg);
      addLog(`ERROR: Battery reset failed - ${errorMsg}`);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#2c3e50" />
      
      <View style={styles.header}>
        <Text style={styles.headerTitle}>BLE Peripheral</Text>
        <Text style={styles.headerSubtitle}>{deviceInfo.deviceName}</Text>
        <Text style={styles.headerInfo}>
          {deviceInfo.manufacturer}
        </Text>
      </View>

      {/* Status Card */}
      <View style={styles.statusCard}>
        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>Bluetooth:</Text>
          <View
            style={[
              styles.statusBadge,
              isAdvertising || isConnected ? styles.statusActive : styles.statusInactive,
            ]}>
            <Text style={styles.statusBadgeText}>
              {isAdvertising || isConnected ? '✓ Aktif' : '✗ Kapalı'}
            </Text>
          </View>
        </View>

        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>Client Durumu:</Text>
          <View
            style={[
              styles.statusBadge,
              isConnected 
                ? styles.statusConnected 
                : isWaitingForClient 
                ? styles.statusWaiting 
                : styles.statusInactive,
            ]}>
            <Text style={styles.statusBadgeText}>
              {isConnected 
                ? '✓ Bağlı' 
                : isWaitingForClient 
                ? '⏳ Bekleniyor' 
                : '✗ Bağlı Değil'}
            </Text>
          </View>
        </View>

        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>Batarya:</Text>
          <View
            style={[
              styles.statusBadge,
              batteryLevel > 50 ? styles.statusActive : styles.statusWarning,
            ]}>
            <Text style={styles.statusBadgeText}>🔋 {batteryLevel}%</Text>
          </View>
        </View>
      </View>

      <ScrollView style={styles.content}>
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
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Hardware:</Text>
            <Text style={styles.infoValue}>{deviceInfo.hardware}</Text>
          </View>
        </View>

        {/* Advertising Control */}
        <Text style={styles.sectionTitle}>Advertising Control</Text>

        <TouchableOpacity
          style={[
            styles.button,
            isAdvertising ? styles.buttonActive : styles.buttonPrimary,
          ]}
          onPress={toggleAdvertising}>
          <Text style={styles.buttonText}>
            {isAdvertising ? 'Stop Advertising' : 'Start Advertising'}
          </Text>
        </TouchableOpacity>

        {/* Battery Simulation */}
        <Text style={styles.sectionTitle}>Battery Simulation</Text>

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.button, styles.buttonSmall, styles.buttonWarning]}
            onPress={simulateBatteryDrain}>
            <Text style={styles.buttonText}>Drain -10%</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, styles.buttonSmall, styles.buttonSuccess]}
            onPress={resetBattery}>
            <Text style={styles.buttonText}>Reset 100%</Text>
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
            4. Client bağlandığında durum otomatik güncellenecek{'\n'}
            5. Client bağlantısı koptuğunda otomatik tekrar yayın başlar{'\n'}
            6. Batarya butonları ile batarya seviyesini simüle edebilirsiniz
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ecf0f1',
  },
  header: {
    backgroundColor: '#2c3e50',
    padding: 20,
    paddingTop: 10,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 16,
    color: '#3498db',
    fontWeight: '600',
  },
  headerInfo: {
    fontSize: 12,
    color: '#95a5a6',
    marginTop: 4,
  },
  statusCard: {
    backgroundColor: '#ffffff',
    margin: 16,
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusLabel: {
    fontSize: 16,
    color: '#2c3e50',
    fontWeight: '500',
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  statusBadgeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
  },
  statusActive: {
    backgroundColor: '#27ae60',
  },
  statusConnected: {
    backgroundColor: '#2ecc71',
  },
  statusWaiting: {
    backgroundColor: '#3498db',
  },
  statusInactive: {
    backgroundColor: '#95a5a6',
  },
  statusWarning: {
    backgroundColor: '#f39c12',
  },
  content: {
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
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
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

export default App;
