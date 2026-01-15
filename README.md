# Lumohs BLE Peripheral Simulator

React Native tabanlı Lumohs BLE cihaz simülatörü. Gerçek Lumohs BLE GATT yapısını simüle ederek, başka React Native uygulamalarının Lumohs cihazlarıyla entegrasyonunu test etmek için kullanılır.

## 🎯 Özellikler

- ✅ **Tam GATT Uyumluluğu**: Gerçek Lumohs BLE GATT yapısına uygun
- ✅ **LED Kontrolü**: 4 renk LED simülasyonu (Red, Green, Blue, White)
- ✅ **Session Yönetimi**: Zamanlı session başlatma/durdurma
- ✅ **Event Sistem**: Button press, light change, power events
- ✅ **Telemetry Data**: Gerçek zamanlı session tick, summary ve event log
- ✅ **Battery Monitoring**: Batarya seviyesi simülasyonu
- ✅ **Real-time Logging**: Tüm event'lerin gerçek zamanlı takibi

## 📱 Ekran Görüntüleri

Uygulama aşağıdaki kontrolleri içerir:
- Advertising kontrolü (başlat/durdur)
- Power toggle
- LED parlaklık kontrolleri (25%, 50%, 100%)
- Session yönetimi
- Event marker butonları
- Battery simülasyonu
- Gerçek zamanlı event log

## 🚀 Kurulum

### Gereksinimler

- Node.js >= 18
- React Native 0.83.1
- iOS: Xcode 15+, iOS 13+
- Android: Android Studio, minSdk 21

### 1. Bağımlılıkları Yükleyin

```bash
cd BluetoothEventApp
npm install
```

### 2. iOS için CocoaPods

```bash
cd ios
bundle install
bundle exec pod install
cd ..
```

### 3. Uygulamayı Çalıştırın

**iOS:**
```bash
npx react-native run-ios
```

**Android:**
```bash
npx react-native run-android
```

## 📖 Kullanım

### Simülatör Tarafı (Bu Uygulama)

1. Uygulamayı başlatın
2. **"📡 Advertising Başlat"** butonuna tıklayın
3. Cihaz adını not alın (örn: `Lumohs-A3F2`)
4. Butonları kullanarak event'leri tetikleyin

### Client Tarafı (Test Edeceğiniz Uygulama)

Detaylı entegrasyon kılavuzu için [LUMOHS_INTEGRATION.md](./LUMOHS_INTEGRATION.md) dosyasına bakın.

**Hızlı örnek:**

```javascript
import { BleManager } from 'react-native-ble-plx';

const manager = new BleManager();

// Lumohs cihazını tara
manager.startDeviceScan(null, null, (error, device) => {
  if (device?.name?.startsWith('Lumohs-')) {
    console.log('Lumohs bulundu:', device.name);
    manager.stopDeviceScan();
    
    // Bağlan ve servisleri keşfet
    device.connect()
      .then(d => d.discoverAllServicesAndCharacteristics())
      .then(d => {
        console.log('Bağlantı başarılı!');
        // Event'leri dinlemeye başla
      });
  }
});
```

## 🔧 GATT Yapısı

### Ana Servisler

| Service | UUID | Açıklama |
|---------|------|----------|
| Device Information | `0x180A` | Üretici, model, firmware bilgileri |
| Battery Service | `0x180F` | Batarya seviyesi (0-100%) |
| Lumohs Control | `5a68a1ce-...` | Cihaz kontrol komutları |
| Lumohs Telemetry | `e68dceaf-...` | Telemetry ve event verileri |

### Kontrol Karakteristikleri

- **Power Command**: Cihazı aç/kapat
- **Light Command**: LED renk ve parlaklık (format: `0xTTBB`)
- **Session Control**: Session başlat/durdur
- **Event Marker**: Event bildirimleri

### Telemetry Karakteristikleri

- **Light Status**: Güncel LED durumu
- **Session Tick**: Her saniye session bilgisi
- **Session Summary**: Session bitişinde özet
- **Event Log**: Tüm event kayıtları

Detaylı GATT dokümantasyonu: [LUMOHS_INTEGRATION.md](./LUMOHS_INTEGRATION.md)

## 💡 LED Komut Formatı

2 byte hex: `0xTTBB`
- `TT`: Target (00=All Off, 01=Red, 02=Green, 03=Blue, 04=White)
- `BB`: Brightness (00-64 hex = 0-100%)

**Örnekler:**

```javascript
0x0000  // Tüm LED'ler kapalı
0x0164  // Red LED %100
0x0232  // Green LED %50
0x030A  // Blue LED %10
0x0464  // White LED %100
```

## 📡 Event Tipleri

Simülatör aşağıdaki event tiplerini destekler:

- `BUTTON_PRESS`: Buton basıldı
- `POWER_ON`: Cihaz açıldı
- `POWER_OFF`: Cihaz kapatıldı
- `SESSION_START`: Session başladı
- `SESSION_END`: Session bitti
- `LIGHT_CHANGED`: LED durumu değişti

Her event şu formatta gönderilir:

```typescript
{
  timestamp_ms: number;      // Session başlangıcından itibaren ms
  event_type: string;        // Event tipi
  value?: number;            // Opsiyonel değer
}
```

## 🔐 İzinler

### iOS (Info.plist)

```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>Bluetooth cihazlarıyla iletişim kurmak için izin gereklidir</string>
<key>NSBluetoothPeripheralUsageDescription</key>
<string>Bluetooth cihazlarına bağlanmak için izin gereklidir</string>
<key>NSLocationWhenInUseUsageDescription</key>
<string>Bluetooth cihazlarını taramak için konum izni gereklidir</string>
```

### Android (AndroidManifest.xml)

```xml
<uses-permission android:name="android.permission.BLUETOOTH_SCAN" />
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
<uses-permission android:name="android.permission.BLUETOOTH_ADVERTISE" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

## 📦 Kullanılan Kütüphaneler

- **react-native-ble-plx** (3.5.0): Bluetooth Low Energy yönetimi
- **react-native-ble-peripheral** (1.x): BLE Peripheral simülasyonu
- **react-native-safe-area-context** (5.6.2): Güvenli alan yönetimi

## 📚 Dokümantasyon

- **[README.md](./README.md)**: Bu dosya - Genel bakış
- **[LUMOHS_INTEGRATION.md](./LUMOHS_INTEGRATION.md)**: Detaylı entegrasyon kılavuzu
- **[BLUETOOTH_EVENTS.md](./BLUETOOTH_EVENTS.md)**: Event dokümantasyonu (eski versiyon)

## 🐛 Sorun Giderme

### Metro Bundler Sorunları

```bash
npx react-native start --reset-cache
```

### iOS Build Sorunları

```bash
cd ios
pod deintegrate
pod install
cd ..
```

### Android Build Sorunları

```bash
cd android
./gradlew clean
cd ..
```

### Bluetooth Sorunları

1. **Cihaz bulunamıyor**: Advertising'in başlatıldığından emin olun
2. **İzin hatası**: Uygulama ayarlarından izinleri kontrol edin
3. **Bağlantı kopuyor**: Cihazlar arası mesafeyi azaltın

## ⚠️ Önemli Notlar

- 🔸 Bu uygulama bir **simülatördür**, gerçek BLE peripheral değildir
- 🔸 Gerçek BLE peripheral için native module implementasyonu gerekir
- 🔸 Event'ler hem BLE notification hem de DeviceEventEmitter üzerinden yayınlanır
- 🔸 iOS'ta BLE Peripheral API'si sınırlıdır
- 🔸 Test için iki ayrı cihaz veya emülatör kullanmanız önerilir

## 🎓 Örnek Kullanım Senaryosu

1. **Simülatörü başlat** → Advertising'i aç
2. **Client'ı başlat** → Lumohs cihazını tara
3. **Bağlan** → Servisleri ve karakteristikleri keşfet
4. **Notification'ları dinle** → Telemetry verilerini al
5. **Komut gönder** → LED'leri kontrol et (client'tan)
6. **Event tetikle** → Button press, session kontrol (simülatörden)
7. **Verileri izle** → Gerçek zamanlı event log'u gör

## 📄 Kaynak Döküman

Bu implementasyon aşağıdaki dökümana dayanmaktadır:

**Lumohs BLE GATT Overview**  
Version 1.0 | October 30, 2025  
Zepto Industries, LLC

## 🤝 Katkıda Bulunma

Pull request'ler kabul edilir. Büyük değişiklikler için lütfen önce bir issue açın.

## 📞 İletişim

**Geliştirici:** AppGenie  
**Tarih:** Ocak 2026  
**React Native Version:** 0.83.1

---

## 📖 Hızlı Başlangıç Özeti

```bash
# 1. Kurulum
npm install
cd ios && bundle exec pod install && cd ..

# 2. Çalıştır
npx react-native run-ios    # veya run-android

# 3. Uygulamada
- "Advertising Başlat" butonuna tıkla
- Cihaz adını not al (Lumohs-XXXX)
- Butonlarla event'leri test et

# 4. Client uygulamanızda
- Lumohs-XXXX cihazını tara
- Bağlan ve servisleri keşfet
- Notification'ları dinle
- Event'leri al ve işle
```

**Detaylı bilgi için:** [LUMOHS_INTEGRATION.md](./LUMOHS_INTEGRATION.md)

---

Made with ❤️ using React Native
