/**
 * Lumohs BLE Peripheral Simulator
 * Simulates a Lumohs BLE device for React Native app testing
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
import {
  LED_TARGETS,
  createLightCommand,
  getLEDTargetName,
  parseLightCommand,
} from './src/constants/LumohsGATT';

function App(): React.JSX.Element {
  const [isAdvertising, setIsAdvertising] = useState<boolean>(false);
  const [batteryLevel, setBatteryLevel] = useState<number>(100);
  const [deviceInfo, setDeviceInfo] = useState(lumohsPeripheral.getDeviceInfo());
  const [isSessionActive, setIsSessionActive] = useState<boolean>(false);
  const [lightStatus, setLightStatus] = useState<number>(0x0000);
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [redBrightness, setRedBrightness] = useState<number>(0);
  const [greenBrightness, setGreenBrightness] = useState<number>(0);
  const [blueBrightness, setBlueBrightness] = useState<number>(0);
  const [whiteBrightness, setWhiteBrightness] = useState<number>(0);

  useEffect(() => {
    console.warn('=======================================');
    console.warn('[App] INITIALIZING BLUETOOTH EVENT APP');
    console.warn('=======================================');
    requestPermissions();
    setupListeners();
    
    // Log initial state
    const deviceInfo = lumohsPeripheral.getDeviceInfo();
    console.warn('[App] Device ready:', deviceInfo.deviceName);
    addLog(`📱 Cihaz hazır: ${deviceInfo.deviceName}`);

    return () => {
      console.log('[App] Cleaning up...');
      lumohsPeripheral.destroy();
    };
  }, []);

  const requestPermissions = async () => {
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
  };

  const setupListeners = () => {
    lumohsPeripheral.on('characteristicUpdate', (data) => {
      const charShort = data.characteristic.substring(0, 8);
      console.log('[App] Characteristic Update:', charShort, data.data);
      // Don't log every update to avoid spam
    });

    lumohsPeripheral.on('advertisingStarted', (data) => {
      console.log('[App] Advertising started:', data);
      setIsAdvertising(true);
    });

    lumohsPeripheral.on('advertisingStopped', () => {
      console.log('[App] Advertising stopped');
      setIsAdvertising(false);
    });
  };

  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString('tr-TR');
    const logMessage = `[${timestamp}] ${message}`;
    setEventLog((prev) => [logMessage, ...prev].slice(0, 15));
  };

  const toggleAdvertising = async () => {
    try {
      if (isAdvertising) {
        addLog('⏹️ Advertising durduruluyor...');
        await lumohsPeripheral.stopAdvertising();
        addLog('✅ Advertising durduruldu');
      } else {
        addLog('📡 Advertising başlatılıyor...');
        await lumohsPeripheral.startAdvertising();
        const deviceInfo = lumohsPeripheral.getDeviceInfo();
        addLog(`✅ Advertising başlatıldı: ${deviceInfo.deviceName}`);
      }
    } catch (error: any) {
      const errorMsg = error?.message || String(error);
      addLog(`❌ Hata: ${errorMsg}`);
      Alert.alert('Hata', 'Advertising durumu değiştirilemedi: ' + errorMsg);
      console.error('[App] Advertising error:', error);
    }
  };

  const handlePowerToggle = () => {
    const newState = !isAdvertising ? 1 : 0;
    lumohsPeripheral.handlePowerCommand(newState);
    addLog(`⚡ Power ${newState === 1 ? 'ON' : 'OFF'} komutu gönderildi`);
  };

  const handleLightControl = (target: number, brightness: number) => {
    const command = createLightCommand(target, brightness);
    lumohsPeripheral.handleLightCommand(command);
    setLightStatus(command);
    
    const targetName = getLEDTargetName(target);
    addLog(`💡 ${targetName} LED: ${brightness}%`);
    
    // Update individual brightness states
    if (target === LED_TARGETS.RED) setRedBrightness(brightness);
    if (target === LED_TARGETS.GREEN) setGreenBrightness(brightness);
    if (target === LED_TARGETS.BLUE) setBlueBrightness(brightness);
    if (target === LED_TARGETS.WHITE) setWhiteBrightness(brightness);
  };

  const handleAllLEDsOff = () => {
    lumohsPeripheral.handleLightCommand(0x0000);
    setLightStatus(0x0000);
    setRedBrightness(0);
    setGreenBrightness(0);
    setBlueBrightness(0);
    setWhiteBrightness(0);
    addLog('🔴 Tüm LED\'ler kapatıldı');
  };

  const handleSessionControl = () => {
    if (isSessionActive) {
      lumohsPeripheral.stopSession();
      setIsSessionActive(false);
      addLog('⏹️ Session durduruldu');
    } else {
      lumohsPeripheral.startSession();
      setIsSessionActive(true);
      addLog('▶️ Session başlatıldı');
    }
  };

  const handleButtonPress = (buttonId: number) => {
    lumohsPeripheral.sendButtonPress(buttonId);
    addLog(`🔘 Button ${buttonId} pressed event gönderildi`);
  };

  const simulateBatteryDrain = () => {
    const newLevel = Math.max(0, batteryLevel - 10);
    console.warn(`🔋 [App] Draining battery: ${batteryLevel}% → ${newLevel}%`);
    setBatteryLevel(newLevel);
    lumohsPeripheral.setBatteryLevel(newLevel);
    addLog(`🔋 Batarya seviyesi: ${newLevel}%`);
  };

  const resetBattery = () => {
    console.warn(`🔋 [App] Resetting battery: ${batteryLevel}% → 100%`);
    setBatteryLevel(100);
    lumohsPeripheral.setBatteryLevel(100);
    addLog('🔋 Batarya sıfırlandı: 100%');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#2c3e50" />
      
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Lumohs BLE Simulator</Text>
        <Text style={styles.headerSubtitle}>{deviceInfo.deviceName}</Text>
        <Text style={styles.headerInfo}>
          {deviceInfo.manufacturer} • {deviceInfo.model}
        </Text>
      </View>

      {/* Status Card */}
      <View style={styles.statusCard}>
        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>Advertising:</Text>
          <View
            style={[
              styles.statusBadge,
              isAdvertising ? styles.statusActive : styles.statusInactive,
            ]}>
            <Text style={styles.statusBadgeText}>
              {isAdvertising ? 'Aktif' : 'Pasif'}
            </Text>
          </View>
        </View>

        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>Session:</Text>
          <View
            style={[
              styles.statusBadge,
              isSessionActive ? styles.statusActive : styles.statusInactive,
            ]}>
            <Text style={styles.statusBadgeText}>
              {isSessionActive ? 'Çalışıyor' : 'Durduruldu'}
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
            <Text style={styles.statusBadgeText}>{batteryLevel}%</Text>
          </View>
        </View>
      </View>

      <ScrollView style={styles.content}>
        {/* Device Control */}
        <Text style={styles.sectionTitle}>Cihaz Kontrolü</Text>

        <TouchableOpacity
          style={[
            styles.button,
            isAdvertising ? styles.buttonActive : styles.buttonPrimary,
          ]}
          onPress={toggleAdvertising}>
          <Text style={styles.buttonText}>
            {isAdvertising ? '📡 Advertising Durdur' : '📡 Advertising Başlat'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.buttonPrimary]}
          onPress={handlePowerToggle}>
          <Text style={styles.buttonText}>⚡ Power Toggle</Text>
        </TouchableOpacity>

        {/* LED Controls */}
        <Text style={styles.sectionTitle}>LED Kontrolleri</Text>

        <TouchableOpacity
          style={[styles.button, styles.buttonDanger]}
          onPress={handleAllLEDsOff}>
          <Text style={styles.buttonText}>🔴 Tüm LED'leri Kapat</Text>
        </TouchableOpacity>

        <View style={styles.ledControlsGrid}>
          <View style={styles.ledControl}>
            <Text style={styles.ledLabel}>🔴 Red ({redBrightness}%)</Text>
            <View style={styles.ledButtons}>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonRed]}
                onPress={() => handleLightControl(LED_TARGETS.RED, 25)}>
                <Text style={styles.buttonSmallText}>25%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonRed]}
                onPress={() => handleLightControl(LED_TARGETS.RED, 50)}>
                <Text style={styles.buttonSmallText}>50%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonRed]}
                onPress={() => handleLightControl(LED_TARGETS.RED, 100)}>
                <Text style={styles.buttonSmallText}>100%</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.ledControl}>
            <Text style={styles.ledLabel}>🟢 Green ({greenBrightness}%)</Text>
            <View style={styles.ledButtons}>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonGreen]}
                onPress={() => handleLightControl(LED_TARGETS.GREEN, 25)}>
                <Text style={styles.buttonSmallText}>25%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonGreen]}
                onPress={() => handleLightControl(LED_TARGETS.GREEN, 50)}>
                <Text style={styles.buttonSmallText}>50%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonGreen]}
                onPress={() => handleLightControl(LED_TARGETS.GREEN, 100)}>
                <Text style={styles.buttonSmallText}>100%</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.ledControl}>
            <Text style={styles.ledLabel}>🔵 Blue ({blueBrightness}%)</Text>
            <View style={styles.ledButtons}>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonBlue]}
                onPress={() => handleLightControl(LED_TARGETS.BLUE, 25)}>
                <Text style={styles.buttonSmallText}>25%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonBlue]}
                onPress={() => handleLightControl(LED_TARGETS.BLUE, 50)}>
                <Text style={styles.buttonSmallText}>50%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonBlue]}
                onPress={() => handleLightControl(LED_TARGETS.BLUE, 100)}>
                <Text style={styles.buttonSmallText}>100%</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.ledControl}>
            <Text style={styles.ledLabel}>⚪ White ({whiteBrightness}%)</Text>
            <View style={styles.ledButtons}>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonWhite]}
                onPress={() => handleLightControl(LED_TARGETS.WHITE, 25)}>
                <Text style={[styles.buttonSmallText, styles.textDark]}>25%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonWhite]}
                onPress={() => handleLightControl(LED_TARGETS.WHITE, 50)}>
                <Text style={[styles.buttonSmallText, styles.textDark]}>50%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonWhite]}
                onPress={() => handleLightControl(LED_TARGETS.WHITE, 100)}>
                <Text style={[styles.buttonSmallText, styles.textDark]}>100%</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Session Control */}
        <Text style={styles.sectionTitle}>Session Kontrolü</Text>

        <TouchableOpacity
          style={[
            styles.button,
            isSessionActive ? styles.buttonDanger : styles.buttonSuccess,
          ]}
          onPress={handleSessionControl}>
          <Text style={styles.buttonText}>
            {isSessionActive ? '⏹️ Session Durdur' : '▶️ Session Başlat'}
          </Text>
        </TouchableOpacity>

        {/* Event Markers */}
        <Text style={styles.sectionTitle}>Event Marker'lar</Text>

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.button, styles.buttonSmall]}
            onPress={() => handleButtonPress(1)}>
            <Text style={styles.buttonText}>Button 1</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, styles.buttonSmall]}
            onPress={() => handleButtonPress(2)}>
            <Text style={styles.buttonText}>Button 2</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, styles.buttonSmall]}
            onPress={() => handleButtonPress(3)}>
            <Text style={styles.buttonText}>Button 3</Text>
          </TouchableOpacity>
        </View>

        {/* Battery Simulation */}
        <Text style={styles.sectionTitle}>Batarya Simülasyonu</Text>

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.button, styles.buttonSmall, styles.buttonWarning]}
            onPress={simulateBatteryDrain}>
            <Text style={styles.buttonText}>🔋 -10%</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, styles.buttonSmall, styles.buttonSuccess]}
            onPress={resetBattery}>
            <Text style={styles.buttonText}>🔋 Reset</Text>
          </TouchableOpacity>
        </View>

        {/* Event Log */}
        <Text style={styles.sectionTitle}>Event Geçmişi</Text>
        <View style={styles.logContainer}>
          {eventLog.length === 0 ? (
            <Text style={styles.logEmpty}>Henüz event gönderilmedi</Text>
          ) : (
            eventLog.map((log, index) => (
              <Text key={index} style={styles.logText}>
                {log}
              </Text>
            ))
          )}
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>ℹ️ Nasıl Kullanılır?</Text>
          <Text style={styles.infoText}>
            1. "Advertising Başlat" butonuna tıklayın{'\n'}
            2. Başka bir RN uygulamasından bu cihazı tarayın{'\n'}
            3. Cihaz adı: {deviceInfo.deviceName}{'\n'}
            4. Butonlarla event'leri tetikleyin{'\n'}
            5. Diğer uygulamada event'leri dinleyin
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
    marginBottom: 12,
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
  buttonDanger: {
    backgroundColor: '#e74c3c',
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
  buttonSmallText: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '600',
  },
  ledControlsGrid: {
    gap: 16,
    marginBottom: 12,
  },
  ledControl: {
    backgroundColor: '#ffffff',
    padding: 12,
    borderRadius: 8,
  },
  ledLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 8,
  },
  ledButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  buttonRed: {
    backgroundColor: '#e74c3c',
  },
  buttonGreen: {
    backgroundColor: '#27ae60',
  },
  buttonBlue: {
    backgroundColor: '#3498db',
  },
  buttonWhite: {
    backgroundColor: '#ecf0f1',
  },
  textDark: {
    color: '#2c3e50',
  },
  logContainer: {
    backgroundColor: '#1e1e1e',
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
    minHeight: 120,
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
