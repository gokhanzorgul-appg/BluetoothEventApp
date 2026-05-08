/**
 * Simple BLE Peripheral
 * Broadcasts device name, battery level, and software version
 * @format
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  StatusBar,
  StyleSheet,
  View,
  Text,
  Alert,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import lumohsPeripheral from './src/services/LumohsPeripheralService';
import ConnectedScreen from './src/screens/ConnectedScreen';
import AdvertisingScreen from './src/screens/AdvertisingScreen';

type SimDeviceInfo = {
  manufacturer: string;
  model: string;
  hardware: string;
  firmware: string;
  software: string;
  deviceName: string;
};

function App(): React.JSX.Element {
  const [isAdvertising, setIsAdvertising] = useState<boolean>(false);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isWaitingForClient, setIsWaitingForClient] = useState<boolean>(false);
  const [batteryLevel, setBatteryLevel] = useState<number>(60);
  const [deviceInfo, _setDeviceInfo] = useState<SimDeviceInfo>(() => lumohsPeripheral.getDeviceInfo());
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [lightStatus, setLightStatus] = useState({ color: 0, brightness: 0 });
  const [tiltStatus, setTiltStatus] = useState<{ tilt_deg: number; in_range: boolean } | null>(null);
  const [sessionActive, setSessionActive] = useState<boolean>(false);
  const [buzzerMuted, setBuzzerMuted] = useState<boolean>(false);

  const requestPermissions = useCallback(async () => {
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
  }, []);

  const setupListeners = useCallback(() => {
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
        setSessionActive(false);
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

      lumohsPeripheral.on('lightStatusChanged', (data) => {
        setLightStatus(data);
        addLog(`💡 Işık: color=${data.color} brightness=${data.brightness}`);
      });

      lumohsPeripheral.on('tiltUpdated', (data) => {
        setTiltStatus({ tilt_deg: data.tiltDeg, in_range: data.inRange });
      });

      // Listen for Light Command from client
      lumohsPeripheral.on('lightCommand', (data) => {
        console.log('[DEVICE_EVENT] Light Command from client:', data);
        setLightStatus({ color: data.color, brightness: data.brightness });
        addLog(`💡 Client > Light: color=${data.color} brightness=${data.brightness}`);
      });

      // Listen for Config writes from client (PDF §13 keyed)
      lumohsPeripheral.on('configWrite', (data: { key?: number; buzzerMute?: boolean }) => {
        console.log('[DEVICE_EVENT] Config write from client:', data);
        if (data.key === 0x01 && typeof data.buzzerMute === 'boolean') {
          setBuzzerMuted(data.buzzerMute);
          addLog(data.buzzerMute ? '🔕 Client > Buzzer: MUTED' : '🔔 Client > Buzzer: UNMUTED');
        } else if (data.key === 0x02) {
          addLog(`⚙️ Client > Config tilt (see log)`);
        } else if (data.key === 0x03) {
          addLog(`⚙️ Client > Config inactivity`);
        } else {
          addLog(`⚙️ Client > Config key=${data.key}`);
        }
      });

      // Listen for Session commands from client
      lumohsPeripheral.on('sessionCommand', (data) => {
        console.log('[DEVICE_EVENT] Session command from client:', data);
        if (data.command === 0x01) {
          setSessionActive(true);
          addLog(`🎯 Client > Session START: ID=${data.sessionId} epoch=${data.epoch}`);
        } else if (data.command === 0x02) {
          setSessionActive(false);
          addLog(`🎯 Client > Session STOP`);
        } else {
          addLog(`🎯 Client > Session: Unknown (${data.command})`);
        }
      });
      
      console.log('[App] Event listeners setup complete');
    } catch (error) {
      console.error('[App] Setup listeners error:', error);
      throw error;
    }
  }, []);

  useEffect(() => {
    console.log('[App] Initializing BLE Peripheral');
    void requestPermissions();
    setupListeners();
    
    const info = lumohsPeripheral.getDeviceInfo();
    console.log('[App] Device ready:', info.deviceName);
    addLog(`Device ready: ${info.deviceName}`);

    return () => {
      console.log('[App] Cleaning up...');
      lumohsPeripheral.destroy();
    };
  }, [requestPermissions, setupListeners]);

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
      console.log(`[App] Resetting battery: ${batteryLevel}% → 60%`);
      setBatteryLevel(60);
      await lumohsPeripheral.setBatteryLevel(60);
      addLog('Battery reset to 60%');
    } catch (error: any) {
      const errorMsg = error?.message || String(error);
      console.error('[App] Battery reset error:', error);
      Alert.alert('Battery Reset Error', errorMsg);
      addLog(`ERROR: Battery reset failed - ${errorMsg}`);
    }
  };

  const handleUpdateLight = (color: number, brightness: number) => {
    lumohsPeripheral.updateLightStatus(color, brightness);
  };

  const handleUpdateTilt = (tiltDeg: number, inRange: boolean) => {
    lumohsPeripheral.simulateTilt(tiltDeg, inRange);
  };

  const handleStartSessionTick = () => {
    lumohsPeripheral.startSession();
    setSessionActive(true);
    addLog('▶️ Session tick started (1Hz auto)');
  };

  const handleStopSessionTick = () => {
    lumohsPeripheral.stopSession();
    setSessionActive(false);
    addLog('⏹️ Session tick stopped');
  };

  const handleSendSingleSessionTick = () => {
    lumohsPeripheral.sendSessionTick();
    addLog('🔥 Single Session Tick sent');
  };

  const handleStartTiltStream = () => {
    lumohsPeripheral.startTiltStream();
    addLog('▶️ Tilt stream started (2Hz)');
  };

  const handleStopTiltStream = () => {
    lumohsPeripheral.stopTiltStream();
    addLog('⏹️ Tilt stream stopped');
  };

  const handleSendDebugMessage = (message: string) => {
    lumohsPeripheral.sendDebugMessage(message);
    addLog(`📤 Debug TX: ${message}`);
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#2c3e50" />
      
      <View style={styles.header}>
        <Text style={styles.headerTitle}>BLE Peripheral Simulator</Text>
        <Text style={styles.headerSubtitle}>{deviceInfo.deviceName}</Text>
        <Text style={styles.headerInfo}>
          {isConnected ? '✅ Connected' : isWaitingForClient ? '⏳ Waiting' : '📡 Ready'}
        </Text>
      </View>

      {isConnected ? (
        <ConnectedScreen
          deviceInfo={deviceInfo}
          batteryLevel={batteryLevel}
          lightStatus={lightStatus}
          tiltStatus={tiltStatus}
          sessionActive={sessionActive}
          buzzerMuted={buzzerMuted}
          eventLog={eventLog}
          onSimulateBatteryDrain={simulateBatteryDrain}
          onResetBattery={resetBattery}
          onUpdateLight={handleUpdateLight}
          onUpdateTilt={handleUpdateTilt}
          onStartSessionTick={handleStartSessionTick}
          onStopSessionTick={handleStopSessionTick}
          onSendSingleSessionTick={handleSendSingleSessionTick}
          onStartTiltStream={handleStartTiltStream}
          onStopTiltStream={handleStopTiltStream}
          onSendDebugMessage={handleSendDebugMessage}
        />
      ) : (
        <AdvertisingScreen
          isAdvertising={isAdvertising}
          isWaitingForClient={isWaitingForClient}
          deviceInfo={deviceInfo}
          batteryLevel={batteryLevel}
          eventLog={eventLog}
          onToggleAdvertising={toggleAdvertising}
          onSimulateBatteryDrain={simulateBatteryDrain}
          onResetBattery={resetBattery}
        />
      )}
    </View>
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
