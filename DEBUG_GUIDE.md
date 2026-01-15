# Debug Guide - Console Loglarını Görme

## 📱 iOS Console Logları

### Yöntem 1: Metro Bundler (Basit)

Terminal'de Metro bundler çalışırken:

```bash
npx react-native start
```

Başka bir terminal'de:

```bash
npx react-native run-ios --device
```

Metro bundler terminal'inde `console.log()` çıktılarını göreceksiniz.

### Yöntem 2: iOS Cihaz Logları (Detaylı)

**Xcode ile:**
1. Xcode → Window → Devices and Simulators
2. Cihazınızı seçin
3. **Open Console** butonuna tıklayın
4. Filter: "BluetoothEventApp" yazın

**Terminal ile:**
```bash
# Tüm loglar
xcrun devicectl device info logs --device <DEVICE_ID>

# Sadece BluetoothEventApp
xcrun devicectl device info logs --device <DEVICE_ID> | grep "BluetoothEventApp"

# Real-time log stream
idevicesyslog | grep "BluetoothEventApp"
```

### Yöntem 3: react-native-logs (Önerilen)

**Kurulum:**
```bash
npm install --save react-native-logs
```

**Kullanım (App.tsx):**
```typescript
import { logger, consoleTransport } from 'react-native-logs';

const log = logger.createLogger({
  transport: consoleTransport,
});

// Artık log kullanın
log.debug('Debug message');
log.info('Info message');
log.warn('Warning message');
log.error('Error message');
```

## 🤖 Android Console Logları

### Yöntem 1: Metro Bundler

iOS ile aynı.

### Yöntem 2: Android Logcat (Detaylı)

```bash
# Tüm loglar
adb logcat

# Sadece React Native
adb logcat | grep "ReactNativeJS"

# Sadece BluetoothEventApp
adb logcat | grep "BluetoothEventApp"

# Bluetooth logları
adb logcat | grep -i bluetooth

# Hata logları
adb logcat *:E

# Temiz başlat
adb logcat -c && adb logcat

# Dosyaya kaydet
adb logcat > logs.txt
```

### Yöntem 3: Android Studio

1. Android Studio'yu açın
2. **Logcat** panelini açın (alt kısım)
3. Filter: "BluetoothEventApp" veya "package:mine"

## 🔍 Ne Aramalısınız?

### BluetoothEventApp (Peripheral)

**Başarılı Başlatma:**
```
[App] Initializing...
📱 Cihaz hazır: Lumohs-XXXX
[Lumohs Peripheral] Starting advertising as: Lumohs-XXXX
[Native] Advertising started: { deviceName: "Lumohs-XXXX" }
✅ Advertising başlatıldı: Lumohs-XXXX
```

**LED Kontrolü:**
```
[Lumohs Peripheral] Light command received: 0x0164
💡 Red LED: 100%
[Lumohs Peripheral] Notify: 55ef8434-... { value: 356, hex: "0x0164" }
[Lumohs Peripheral] Native characteristic updated successfully
```

**Session:**
```
[Lumohs Peripheral] Session started: 1
▶️ Session başlatıldı
[Lumohs Peripheral] Notify: da7546ea-... { elapsed_ms: 1000, session_id: 1 }
[Lumohs Peripheral] Notify: da7546ea-... { elapsed_ms: 2000, session_id: 1 }
```

**Hatalar:**
```
❌ Hata: <hata mesajı>
[Lumohs Peripheral] Native update skipped (no subscribers): <sebep>
```

### LumohsClient (Central)

**Tarama:**
```
🔍 Lumohs cihazları taranıyor...
✅ Cihaz bulundu: Lumohs-XXXX
🔗 Lumohs-XXXX cihazına bağlanılıyor...
```

**Bağlantı:**
```
✅ Bağlantı başarılı: Lumohs-XXXX
📋 3 servis bulundu
🔔 Notification'lar başlatıldı
```

**Event'ler:**
```
💡 Light Status: 0x0164
⏱️ Session Tick: 5s (ID: 1)
📝 Event: BUTTON_PRESS (value: 1)
🔋 Battery: 90%
```

## 🐛 Yaygın Hatalar ve Çözümleri

### "Native module not available"

**Neden:** Native module düzgün compile edilmemiş.

**Çözüm:**
```bash
# iOS
cd ios
pod deintegrate
pod install
cd ..
npx react-native run-ios --device

# Android
cd android
./gradlew clean
cd ..
npx react-native run-android
```

### "Failed to update characteristic"

**Neden:** Henüz client bağlanmamış veya subscribe olmamış.

**Çözüm:** Normal! Client bağlanana kadar bu hata beklenir. Artık `warn` level'da loglanan ve UI'ı etkilemeyen bir durum.

### "Scan error: Bluetooth is powered off"

**Neden:** Bluetooth kapalı.

**Çözüm:** 
- iOS: Settings → Bluetooth → Açık
- Android: Settings → Bluetooth → Açık

### "Permission denied"

**Neden:** Bluetooth izinleri verilmemiş.

**Çözüm:**
- iOS: Settings → BluetoothEventApp → Bluetooth → Açık
- Android: Uygulama ilk açılışta izin isteyecek, verin

## 📊 Debug Build vs Release Build

### Debug Build (Önerilen Test İçin)

```bash
# iOS
npx react-native run-ios --device --configuration Debug

# Android
npx react-native run-android --variant=debug
```

**Avantajları:**
- Console loglar görünür ✅
- Hot reload çalışır ✅
- Metro bundler bağlı ✅

### Release Build

```bash
# iOS
npx react-native run-ios --device --configuration Release

# Android
npx react-native run-android --variant=release
```

**Avantajları:**
- Daha hızlı ⚡
- Gerçek kullanım performansı
- console.log() çalışmaz ❌

## 🛠️ Debugging Tools

### React Native Debugger

```bash
brew install --cask react-native-debugger
```

Uygulama çalışırken `Cmd + D` (iOS) veya `Cmd + M` (Android) → **Debug**

### Flipper (Facebook)

```bash
brew install --cask flipper
```

Otomatik olarak device'ı bulur ve bağlanır.

**Özellikler:**
- Network inspector
- Layout inspector
- Logs viewer
- React DevTools
- **Native logs** ✅

## 📝 Logging Best Practices

### Console Log Seviyeleri

```typescript
console.debug('[Component] Debug info');  // Development only
console.log('[Component] Info');          // General info
console.warn('[Component] Warning');      // Potansiyel sorunlar
console.error('[Component] Error', err);  // Hatalar
```

### Prefix Kullanın

```typescript
console.log('[App]', 'Message');
console.log('[Lumohs Peripheral]', 'Message');
console.log('[Native]', 'Message');
console.log('[BLE Client]', 'Message');
```

Bu şekilde filtreleme yapmak kolay olur:
```bash
adb logcat | grep "\[Lumohs Peripheral\]"
```

## 🔬 Network Inspector (BLE için)

BLE paketlerini görmek için:

### iOS - PacketLogger

1. Xcode → Window → Devices and Simulators
2. Cihazınızı seçin
3. **Gear icon** → **Start Recording**
4. BLE trafiğini kaydet

### Android - HCI Snoop Log

1. Settings → Developer Options
2. **Enable Bluetooth HCI snoop log** → Açık
3. Bluetooth kullanın
4. Pull log: `adb pull /sdcard/Android/data/btsnoop_hci.log`
5. Wireshark ile açın

## ✅ Test Checklist

Debugging öncesi kontrol edin:

- [ ] Metro bundler çalışıyor
- [ ] Debug build kullanılıyor (release değil)
- [ ] Cihaz terminal'e bağlı
- [ ] Bluetooth açık
- [ ] İzinler verilmiş
- [ ] console.log() test edildi
- [ ] Logcat/devicectl çalışıyor

---

**Sorun devam ederse:** Yukarıdaki log komutlarıyla tam log çıktısını paylaşın!
