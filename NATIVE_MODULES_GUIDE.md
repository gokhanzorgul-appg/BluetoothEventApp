# Native BLE Peripheral Implementation Guide

Bu döküman, gerçek BLE Peripheral native modüllerinin nasıl çalıştığını ve nasıl kullanılacağını açıklar.

## 🎯 Ne Yaptık?

Gerçek BLE Peripheral için **native modüller** yazdık:
- ✅ iOS: Swift (CoreBluetooth CBPeripheralManager)
- ✅ Android: Kotlin (BluetoothLeAdvertiser + BluetoothGattServer)
- ✅ React Native TypeScript Bridge
- ✅ Otomatik entegrasyon

## 📁 Eklenen Dosyalar

### iOS Native Module
```
ios/BluetoothEventApp/
├── LumohsPeripheralManager.swift  # Swift native module
├── LumohsPeripheralManager.m      # Objective-C bridge
└── BluetoothEventApp-Bridging-Header.h  # Bridging header
```

### Android Native Module
```
android/app/src/main/java/com/bluetootheventapp/
├── LumohsPeripheralModule.kt      # Kotlin native module
└── LumohsPeripheralPackage.kt     # Module package
```

### React Native Bridge
```
src/services/
├── NativeLumohsPeripheral.ts      # TypeScript interface
└── LumohsPeripheralService.ts     # Updated to use native modules
```

## 🔧 iOS Xcode Yapılandırması

### 1. Xcode'da Projeyi Açın

```bash
cd ios
open BluetoothEventApp.xcworkspace
```

### 2. Swift Bridging Header Ayarı

1. Xcode'da `BluetoothEventApp` target'ı seçin
2. **Build Settings** → **Swift Compiler - General**
3. **Objective-C Bridging Header** → `BluetoothEventApp/BluetoothEventApp-Bridging-Header.h`

### 3. Swift Files Ekleyin

Sol panelde `BluetoothEventApp` folder'ına sağ tıklayın → **Add Files to "BluetoothEventApp"**

Eklenecek dosyalar:
- `LumohsPeripheralManager.swift`
- `LumohsPeripheralManager.m`
- `BluetoothEventApp-Bridging-Header.h`

**Önemli:** "Copy items if needed" işaretleyin ve "BluetoothEventApp" target'ının seçili olduğundan emin olun.

### 4. Background Modes Aktif Edin

1. Target → **Signing & Capabilities**
2. **+ Capability** → **Background Modes**
3. Şunları işaretleyin:
   - ✅ Uses Bluetooth LE accessories
   - ✅ Acts as a Bluetooth LE accessory

### 5. Build ve Run

```bash
npx react-native run-ios
```

## 🤖 Android Yapılandırması

Android tarafı otomatik olarak yapılandırıldı! ✅

`MainApplication.kt` dosyasına `LumohsPeripheralPackage()` eklendi.

### Build ve Run

```bash
npx react-native run-android
```

## 📱 Kullanım

### JavaScript/TypeScript Tarafı

Uygulama artık otomatik olarak native modülleri kullanıyor. Hiçbir kod değişikliği gerekmez!

```typescript
import lumohsPeripheral from './src/services/LumohsPeripheralService';

// Advertising başlat (artık gerçek BLE!)
await lumohsPeripheral.startAdvertising();

// LED kontrolü (gerçek BLE notification)
lumohsPeripheral.handleLightCommand(0x0164); // Red LED %100
```

### Native Event'ler

Native modüller şu event'leri gönderir:

**iOS & Android:**
- `onPeripheralStateChange`: Bluetooth durumu değişti
- `onAdvertisingStarted`: Advertising başladı
- `onAdvertisingStopped`: Advertising durdu
- `onSubscribed`: Client notification'a subscribe oldu
- `onUnsubscribed`: Client subscription'ı iptal etti
- `onReadRequest`: Client characteristic okudu
- `onWriteRequest`: Client characteristic'e yazdı

**Sadece Android:**
- `onDeviceConnected`: Cihaz bağlandı
- `onDeviceDisconnected`: Cihaz ayrıldı

## 🧪 Test Etme

### 1. BluetoothEventApp'i Başlatın

```bash
cd /Users/gokhanzorgul/Dev/Appgenie/Example/BluetoothEventApp
npx react-native run-ios
# veya
npx react-native run-android
```

### 2. Advertising Başlatın

Uygulamada **"📡 Advertising Başlat"** butonuna tıklayın.

Console log'da göreceksiniz:
```
[Lumohs Peripheral] Starting advertising as: Lumohs-A3F2
[Native] Advertising started: { deviceName: "Lumohs-A3F2" }
```

### 3. LumohsClient ile Tarayın

Ayrı bir cihazda:

```bash
cd /Users/gokhanzorgul/Dev/Appgenie/Example/LumohsClient
npx react-native run-ios
# veya
npx react-native run-android
```

**"🔍 Lumohs Tara"** butonuna tıklayın.

### 4. Cihaz Bulunacak! 🎉

LumohsClient console log:
```
✅ Cihaz bulundu: Lumohs-A3F2
🔗 Lumohs-A3F2 cihazına bağlanılıyor...
✅ Bağlantı başarılı: Lumohs-A3F2
📋 3 servis bulundu
🔔 Notification'lar başlatıldı
```

### 5. Event'leri Test Edin

**Simülatörde (BluetoothEventApp):**
- "▶️ Session Başlat" → Client'ta Session Tick notification'ları gelir
- "Red 100%" butonuna bas → Client'ta Light Status notification'ı gelir
- "Button 1" bas → Client'ta Event Log notification'ı gelir

**Client'ta (LumohsClient):**
- "Red 100%" butonuna bas → Simülatörde light changed event'i görünür
- Gerçek zamanlı event log'u izleyin

## 🔍 Debug ve Sorun Giderme

### iOS Debug

Xcode'da console log'ları görmek için:
1. Xcode → Window → Devices and Simulators
2. Cihazınızı seçin → Console'u açın

Veya terminal'de:
```bash
xcrun simctl spawn booted log stream --predicate 'processImagePath contains "BluetoothEventApp"'
```

### Android Debug

```bash
adb logcat | grep -i bluetooth
```

### Yaygın Sorunlar

**1. "Native module not available" Hatası**

**Çözüm (iOS):**
- Xcode'da dosyaların target'a eklendiğini kontrol edin
- Bridging Header yolunu kontrol edin
- Clean Build Folder: `Cmd + Shift + K`
- Rebuild

**Çözüm (Android):**
- `MainApplication.kt`'de `LumohsPeripheralPackage()` eklendiğini kontrol edin
- Clean build: `cd android && ./gradlew clean`
- Rebuild

**2. Cihaz Bulunamıyor**

**iOS:**
- Simülatör BLE desteklemez, **fiziksel cihaz** kullanın
- Settings → Privacy → Bluetooth → BluetoothEventApp → Açık

**Android:**
- Konum servisleri açık olmalı
- Bluetooth izinleri verilmiş olmalı
- API 31+ için BLUETOOTH_ADVERTISE izni

**3. Build Hatası (iOS)**

```
'React/RCTBridgeModule.h' file not found
```

**Çözüm:**
```bash
cd ios
pod deintegrate
pod install
```

**4. Build Hatası (Android)**

```
Unresolved reference: LumohsPeripheralPackage
```

**Çözüm:**
- Android Studio'da Sync Project with Gradle Files
- Invalidate Caches and Restart

## 📊 Native API Referansı

### iOS (Swift)

```swift
class LumohsPeripheralManager: RCTEventEmitter, CBPeripheralManagerDelegate {
    func startAdvertising() -> Promise<[String: Any]>
    func stopAdvertising() -> Promise<[String: Any]>
    func updateCharacteristic(serviceUUID: String, characteristicUUID: String, value: String) -> Promise<[String: Any]>
}
```

### Android (Kotlin)

```kotlin
class LumohsPeripheralModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule {
    fun startAdvertising(promise: Promise)
    fun stopAdvertising(promise: Promise)
    fun updateCharacteristic(serviceUUID: String, characteristicUUID: String, value: String, promise: Promise)
}
```

### TypeScript Bridge

```typescript
class NativeLumohsPeripheral {
    async startAdvertising(): Promise<{ success: boolean; deviceName?: string }>
    async stopAdvertising(): Promise<{ success: boolean }>
    async updateCharacteristic(serviceUUID: string, characteristicUUID: string, value: string): Promise<{ success: boolean }>
    
    addEventListener<K extends keyof NativePeripheralEvents>(event: K, callback: NativePeripheralEvents[K]): void
    removeEventListener(event: keyof NativePeripheralEvents): void
}
```

## 🎓 Nasıl Çalışıyor?

### 1. Advertising (iOS)

```swift
let advertisementData: [String: Any] = [
    CBAdvertisementDataServiceUUIDsKey: [
        CBUUID(string: "5A68A1CE-576D-4C22-97AE-EA4FCE3CDEAB"),
        CBUUID(string: "E68DCEAF-7700-4210-98D9-A9B39C94792D")
    ],
    CBAdvertisementDataLocalNameKey: "Lumohs-XXXX"
]

peripheralManager.startAdvertising(advertisementData)
```

### 2. GATT Server Setup (Android)

```kotlin
bluetoothGattServer = bluetoothManager?.openGattServer(context, gattServerCallback)

// Add Control Service
val controlService = BluetoothGattService(
    UUID.fromString("5a68a1ce-576d-4c22-97ae-ea4fce3cdeab"),
    BluetoothGattService.SERVICE_TYPE_PRIMARY
)

bluetoothGattServer?.addService(controlService)
```

### 3. Notification Gönderme

**iOS:**
```swift
let success = peripheralManager.updateValue(
    data,
    for: characteristic,
    onSubscribedCentrals: nil
)
```

**Android:**
```kotlin
bluetoothGattServer?.notifyCharacteristicChanged(
    device,
    characteristic,
    false
)
```

## 📈 Performance Tips

1. **Notification Rate:** Her saniyeden fazla notification göndermekten kaçının
2. **Data Size:** Notification data'yı küçük tutun (<20 bytes ideal)
3. **Connection Interval:** iOS'ta 30ms, Android'de 7.5ms minimum
4. **MTU:** iOS default 185, Android 23 (negotiate edilebilir)

## 🔐 Güvenlik Notları

- Pairing/Bonding implementasyonu eklenmedi (gerekirse eklenebilir)
- Tüm karakteristikler şifrelenmemiş (production için encryption ekleyin)
- Write işlemleri şu anda doğrulanmıyor

## 📚 Ek Kaynaklar

- [iOS CoreBluetooth Documentation](https://developer.apple.com/documentation/corebluetooth)
- [Android BLE Guide](https://developer.android.com/guide/topics/connectivity/bluetooth/ble-overview)
- [Bluetooth GATT Specifications](https://www.bluetooth.com/specifications/gatt/)
- [React Native Native Modules](https://reactnative.dev/docs/native-modules-intro)

## ✅ Checklist

Test etmeden önce:

- [ ] Xcode'da Swift dosyaları target'a eklendi
- [ ] Bridging Header ayarlandı
- [ ] Background Modes aktif (iOS)
- [ ] Bluetooth izinleri verildi (her iki platform)
- [ ] Konum servisleri açık (Android)
- [ ] Fiziksel cihaz kullanılıyor (iOS)
- [ ] Two ayrı fiziksel cihaz hazır (biri simülatör, biri client)

## 🎉 Başarı Kriterleri

Eğer şunları görüyorsanız, her şey çalışıyor demektir:

✅ LumohsClient cihazı taradığında `Lumohs-XXXX` bulunuyor  
✅ Bağlantı başarılı oluyor  
✅ Servisler keşfediliyor (3 servis)  
✅ Notification'lar alınıyor  
✅ LED komutları çalışıyor  
✅ Event log'da mesajlar görünüyor  

---

**Tebrikler! Artık gerçek BLE Peripheral'ınız var!** 🎊
