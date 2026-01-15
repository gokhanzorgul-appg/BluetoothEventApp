/**
 * Lumohs BLE Client Example
 * Bu dosya, Lumohs BLE Peripheral Simulator'a bağlanmak için örnek kod içerir
 * 
 * KULLANIM:
 * 1. Bu kodu kendi React Native projenize kopyalayın
 * 2. react-native-ble-plx kütüphanesini yükleyin: npm install react-native-ble-plx
 * 3. iOS için: cd ios && pod install
 * 4. Gerekli izinleri AndroidManifest.xml ve Info.plist'e ekleyin
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import { BleManager, Device } from 'react-native-ble-plx';

// Lumohs GATT UUIDs
const LUMOHS_CONTROL_SERVICE = '5a68a1ce-576d-4c22-97ae-ea4fce3cdeab';
const LUMOHS_TELEMETRY_SERVICE = 'e68dceaf-7700-4210-98d9-a9b39c94792d';
const BATTERY_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';

const LIGHT_COMMAND_CHAR = 'c434a138-ed2c-4c27-a479-c678ef511af8';
const SESSION_CONTROL_CHAR = 'edee3136-43c1-4e76-9c21-7b88996cf1a3';
const EVENT_MARKER_CHAR = '5b0197f6-7ea4-4a3b-ae85-847dd004aa79';

const LIGHT_STATUS_CHAR = '55ef8434-2605-4ec1-b0d7-7f7567034501';
const SESSION_TICK_CHAR = 'da7546ea-2853-4c42-b87c-561d10cb0c02';
const SESSION_SUMMARY_CHAR = '37d7a1c2-759a-4876-b280-f816a8c0f7be';
const EVENT_LOG_CHAR = 'bfc16370-e2f1-460a-a774-89cf1a8ebb94';
const BATTERY_LEVEL_CHAR = '00002a19-0000-1000-8000-00805f9b34fb';

const manager = new BleManager();

export default function LumohsClient() {
  const [isScanning, setIsScanning] = useState(false);
  const [connectedDevice, setConnectedDevice] = useState<Device | null>(null);
  const [deviceName, setDeviceName] = useState<string>('');
  const [batteryLevel, setBatteryLevel] = useState<number>(0);
  const [eventLog, setEventLog] = useState<string[]>([]);

  useEffect(() => {
    requestPermissions();
    
    return () => {
      manager.destroy();
    };
  }, []);

  const requestPermissions = async () => {
    if (Platform.OS === 'android') {
      if (Platform.Version >= 31) {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ]);
      }
    }
  };

  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString('tr-TR');
    const logMessage = `[${timestamp}] ${message}`;
    setEventLog((prev) => [logMessage, ...prev].slice(0, 20));
  };

  const scanForDevices = () => {
    setIsScanning(true);
    addLog('🔍 Lumohs cihazları taranıyor...');

    manager.startDeviceScan(null, null, (error, device) => {
      if (error) {
        console.error('Scan error:', error);
        setIsScanning(false);
        return;
      }

      if (device && device.name && device.name.startsWith('Lumohs-')) {
        addLog(`✅ Cihaz bulundu: ${device.name}`);
        manager.stopDeviceScan();
        setIsScanning(false);
        connectToDevice(device);
      }
    });

    // 10 saniye sonra taramayı durdur
    setTimeout(() => {
      if (isScanning) {
        manager.stopDeviceScan();
        setIsScanning(false);
        addLog('⏹️ Tarama durduruldu');
      }
    }, 10000);
  };

  const connectToDevice = async (device: Device) => {
    try {
      addLog(`🔗 ${device.name} cihazına bağlanılıyor...`);

      const connected = await device.connect();
      await connected.discoverAllServicesAndCharacteristics();

      setConnectedDevice(connected);
      setDeviceName(device.name || 'Unknown');
      addLog(`✅ Bağlantı başarılı: ${device.name}`);

      // Servisleri listele
      const services = await connected.services();
      addLog(`📋 ${services.length} servis bulundu`);

      // Notification'ları başlat
      setupNotifications(connected);
      
      // Batarya seviyesini oku
      readBatteryLevel(connected);
    } catch (error) {
      addLog(`❌ Bağlantı hatası: ${error}`);
      console.error('Connection error:', error);
    }
  };

  const setupNotifications = (device: Device) => {
    // Light Status
    device.monitorCharacteristicForService(
      LUMOHS_TELEMETRY_SERVICE,
      LIGHT_STATUS_CHAR,
      (error, characteristic) => {
        if (error) return;
        if (characteristic?.value) {
          try {
            const decoded = Buffer.from(characteristic.value, 'base64').toString();
            const data = JSON.parse(decoded);
            addLog(`💡 Light Status: ${data.hex}`);
          } catch (e) {
            console.error('Light status parse error:', e);
          }
        }
      }
    );

    // Session Tick
    device.monitorCharacteristicForService(
      LUMOHS_TELEMETRY_SERVICE,
      SESSION_TICK_CHAR,
      (error, characteristic) => {
        if (error) return;
        if (characteristic?.value) {
          try {
            const decoded = Buffer.from(characteristic.value, 'base64').toString();
            const data = JSON.parse(decoded);
            addLog(`⏱️ Session Tick: ${(data.elapsed_ms / 1000).toFixed(0)}s (ID: ${data.session_id})`);
          } catch (e) {
            console.error('Session tick parse error:', e);
          }
        }
      }
    );

    // Session Summary
    device.monitorCharacteristicForService(
      LUMOHS_TELEMETRY_SERVICE,
      SESSION_SUMMARY_CHAR,
      (error, characteristic) => {
        if (error) return;
        if (characteristic?.value) {
          try {
            const decoded = Buffer.from(characteristic.value, 'base64').toString();
            const data = JSON.parse(decoded);
            addLog(`📊 Session Summary: ID ${data.session_id}, ${(data.duration_ms / 1000).toFixed(0)}s, ${data.events_logged} events`);
          } catch (e) {
            console.error('Session summary parse error:', e);
          }
        }
      }
    );

    // Event Log
    device.monitorCharacteristicForService(
      LUMOHS_TELEMETRY_SERVICE,
      EVENT_LOG_CHAR,
      (error, characteristic) => {
        if (error) return;
        if (characteristic?.value) {
          try {
            const decoded = Buffer.from(characteristic.value, 'base64').toString();
            const data = JSON.parse(decoded);
            addLog(`📝 Event: ${data.event_type} (value: ${data.value})`);
          } catch (e) {
            console.error('Event log parse error:', e);
          }
        }
      }
    );

    // Battery Level
    device.monitorCharacteristicForService(
      BATTERY_SERVICE,
      BATTERY_LEVEL_CHAR,
      (error, characteristic) => {
        if (error) return;
        if (characteristic?.value) {
          try {
            const decoded = Buffer.from(characteristic.value, 'base64').toString();
            const data = JSON.parse(decoded);
            setBatteryLevel(data.level);
            addLog(`🔋 Battery: ${data.level}%`);
          } catch (e) {
            console.error('Battery parse error:', e);
          }
        }
      }
    );

    addLog('🔔 Notification\'lar başlatıldı');
  };

  const readBatteryLevel = async (device: Device) => {
    try {
      const characteristic = await device.readCharacteristicForService(
        BATTERY_SERVICE,
        BATTERY_LEVEL_CHAR
      );
      
      if (characteristic.value) {
        const decoded = Buffer.from(characteristic.value, 'base64').toString();
        const data = JSON.parse(decoded);
        setBatteryLevel(data.level);
        addLog(`🔋 Battery okuma: ${data.level}%`);
      }
    } catch (error) {
      console.error('Battery read error:', error);
    }
  };

  const sendLightCommand = async (target: number, brightness: number) => {
    if (!connectedDevice) {
      Alert.alert('Hata', 'Cihaz bağlı değil');
      return;
    }

    try {
      const command = (target << 8) | brightness;
      const buffer = Buffer.alloc(2);
      buffer.writeUInt16BE(command, 0);
      const base64 = buffer.toString('base64');

      await connectedDevice.writeCharacteristicWithResponseForService(
        LUMOHS_CONTROL_SERVICE,
        LIGHT_COMMAND_CHAR,
        base64
      );

      const ledNames = ['All Off', 'Red', 'Green', 'Blue', 'White'];
      addLog(`📤 LED komutu gönderildi: ${ledNames[target]} ${brightness}%`);
    } catch (error) {
      addLog(`❌ LED komut hatası: ${error}`);
    }
  };

  const disconnect = async () => {
    if (connectedDevice) {
      try {
        await connectedDevice.cancelConnection();
        setConnectedDevice(null);
        setDeviceName('');
        addLog('🔌 Bağlantı kesildi');
      } catch (error) {
        console.error('Disconnect error:', error);
      }
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Lumohs Client</Text>
        <Text style={styles.headerSubtitle}>
          {connectedDevice ? `Bağlı: ${deviceName}` : 'Bağlantı yok'}
        </Text>
        {connectedDevice && (
          <Text style={styles.batteryText}>🔋 {batteryLevel}%</Text>
        )}
      </View>

      <View style={styles.controls}>
        {!connectedDevice ? (
          <TouchableOpacity
            style={[styles.button, styles.buttonPrimary]}
            onPress={scanForDevices}
            disabled={isScanning}>
            <Text style={styles.buttonText}>
              {isScanning ? '🔍 Taranıyor...' : '🔍 Lumohs Tara'}
            </Text>
          </TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity
              style={[styles.button, styles.buttonDanger]}
              onPress={disconnect}>
              <Text style={styles.buttonText}>🔌 Bağlantıyı Kes</Text>
            </TouchableOpacity>

            <Text style={styles.sectionTitle}>LED Kontrolleri</Text>

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonRed]}
                onPress={() => sendLightCommand(1, 100)}>
                <Text style={styles.buttonSmallText}>Red 100%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonGreen]}
                onPress={() => sendLightCommand(2, 100)}>
                <Text style={styles.buttonSmallText}>Green 100%</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonBlue]}
                onPress={() => sendLightCommand(3, 50)}>
                <Text style={styles.buttonSmallText}>Blue 50%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.buttonSmall, styles.buttonWhite]}
                onPress={() => sendLightCommand(4, 100)}>
                <Text style={[styles.buttonSmallText, styles.textDark]}>White 100%</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.button, styles.buttonDanger]}
              onPress={() => sendLightCommand(0, 0)}>
              <Text style={styles.buttonText}>🔴 Tüm LED'leri Kapat</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <ScrollView style={styles.logContainer}>
        <Text style={styles.logTitle}>Event Log</Text>
        {eventLog.map((log, index) => (
          <Text key={index} style={styles.logText}>
            {log}
          </Text>
        ))}
      </ScrollView>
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
    paddingTop: 50,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#3498db',
    marginTop: 4,
  },
  batteryText: {
    fontSize: 16,
    color: '#27ae60',
    marginTop: 8,
    fontWeight: '600',
  },
  controls: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginTop: 16,
    marginBottom: 12,
  },
  button: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    alignItems: 'center',
  },
  buttonPrimary: {
    backgroundColor: '#3498db',
  },
  buttonDanger: {
    backgroundColor: '#e74c3c',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  buttonSmall: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonSmallText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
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
    flex: 1,
    backgroundColor: '#1e1e1e',
    margin: 16,
    borderRadius: 8,
    padding: 12,
  },
  logTitle: {
    color: '#00ff00',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  logText: {
    color: '#00ff00',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
    marginBottom: 4,
  },
});
