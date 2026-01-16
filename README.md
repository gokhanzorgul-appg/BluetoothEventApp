# Simple BLE Peripheral

React Native tabanlı basit BLE peripheral uygulaması. Client uygulamalarının BLE entegrasyonunu test etmek için temel cihaz bilgilerini (device name, battery level, software version) yayınlar.

## 🎯 Özellikler

- ✅ **Device Information Service**: Manufacturer, model, hardware, software bilgileri
- ✅ **Battery Service**: Batarya seviyesi yayını ve simülasyonu
- ✅ **BLE Advertising**: Standard BLE advertising
- ✅ **Simple Interface**: Temiz ve basit kullanıcı arayüzü
- ✅ **Real-time Logging**: Event logları

## 📱 Uygulama Kontrolleri

Uygulama aşağıdaki kontrolleri içerir:
- Device bilgilerini görüntüleme (name, model, software, hardware)
- Advertising kontrolü (başlat/durdur)
- Battery simülasyonu (-10%, Reset)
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

### Peripheral Tarafı (Bu Uygulama)

1. Uygulamayı başlatın
2. **"Start Advertising"** butonuna tıklayın
3. Cihaz adını not alın (örn: `Lumohs-A3F2`)
4. Battery simülasyonu için butonları kullanın

### Client Tarafı (Test Edeceğiniz Uygulama)

**Hızlı örnek:**

```javascript
import { BleManager } from 'react-native-ble-plx';

const manager = new BleManager();

// Cihazı tara
manager.startDeviceScan(null, null, (error, device) => {
  if (device?.name?.startsWith('Lumohs-')) {
    console.log('Device found:', device.name);
    manager.stopDeviceScan();
    
    // Bağlan ve servisleri keşfet
    device.connect()
      .then(d => d.discoverAllServicesAndCharacteristics())
      .then(d => {
        console.log('Connected successfully!');
        
        // Battery level'i oku
        return d.readCharacteristicForService(
          '0000180F-0000-1000-8000-00805F9B34FB',  // Battery Service
          '00002A19-0000-1000-8000-00805F9B34FB'   // Battery Level
        );
      })
      .then(char => {
        const batteryLevel = char.value; // Base64 decode needed
        console.log('Battery level:', batteryLevel);
      });
  }
});
```

## 🔧 GATT Yapısı

### Ana Servisler

| Service | UUID | Açıklama |
|---------|------|----------|
| Device Information | `0000180A-0000-1000-8000-00805F9B34FB` | Üretici, model, software, hardware bilgileri |
| Battery Service | `0000180F-0000-1000-8000-00805F9B34FB` | Batarya seviyesi (0-100%) |

### Device Information Characteristics

| Characteristic | UUID | Açıklama | Örnek Değer |
|----------------|------|----------|-------------|
| Manufacturer Name | `00002A29-...` | Üretici adı | "Nano Surgical, Inc." |
| Model Number | `00002A24-...` | Model numarası | "NLS-A3F2" |
| Software Revision | `00002A28-...` | Software versiyonu | "v1.0.0" |
| Hardware Revision | `00002A27-...` | Hardware versiyonu | "Rev A" |

### Battery Service Characteristics

| Characteristic | UUID | Properties | Açıklama |
|----------------|------|------------|----------|
| Battery Level | `00002A19-...` | Read, Notify | Batarya seviyesi (0-100) |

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

## 📦 Native Implementation

Bu uygulama native iOS modülü kullanarak gerçek BLE peripheral olarak çalışır:

- **iOS**: CoreBluetooth framework ile native BLE Peripheral
- **Android**: (Gelecekte eklenecek)

Native modül dosyaları:
- `ios/BluetoothEventApp/LumohsPeripheralManager.swift`
- `ios/BluetoothEventApp/LumohsPeripheralManager.m`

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

- 🔸 Bu uygulama native iOS modülü ile **gerçek BLE peripheral** olarak çalışır
- 🔸 iOS'ta gerçek cihazda test edilmelidir (simulator'da Bluetooth çalışmaz)
- 🔸 Battery level değişiklikleri connected client'lara notify edilir
- 🔸 Tüm servisler read-only (client'tan yazma yapılamaz)
- 🔸 Test için iki ayrı fiziksel cihaz kullanmanız önerilir

## 🎓 Örnek Kullanım Senaryosu

1. **Peripheral'ı başlat** → Advertising'i aç
2. **Client'ı başlat** → Cihazı tara ve bul
3. **Bağlan** → Servisleri ve karakteristikleri keşfet
4. **Bilgileri oku** → Device info ve battery level'i oku
5. **Notification'a subscribe** → Battery değişikliklerini dinle
6. **Battery simüle et** → Peripheral'dan battery'yi değiştir
7. **Client'ta gözlemle** → Notification'ları al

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

# 2. Çalıştır (gerçek cihazda!)
npx react-native run-ios --device

# 3. Uygulamada
- "Start Advertising" butonuna tıkla
- Cihaz adını not al (Lumohs-XXXX)
- Battery simülasyonu için butonları kullan

# 4. Client uygulamanızda
- Lumohs-XXXX cihazını tara
- Bağlan ve servisleri keşfet
- Device info ve battery bilgilerini oku
- Battery notification'larına subscribe ol
```

## 🆕 Ne Değişti?

Bu versiyon sadeleştirilmiş ve basitleştirilmiştir:

- ✅ Sadece temel BLE servisleri (Battery, Device Info)
- ✅ Gereksiz LED kontrolleri kaldırıldı
- ✅ Session yönetimi kaldırıldı
- ✅ Event marker sistemi kaldırıldı
- ✅ Daha temiz ve anlaşılır kod yapısı
- ✅ Client uygulamaları için ideal test ortamı

---

Made with ❤️ using React Native
