# Lumohs BLE Peripheral Integration Guide

Bu döküman, Lumohs BLE Peripheral Simulator'ı kullanarak başka bir React Native uygulamasında nasıl Lumohs cihazlarını simüle edebileceğinizi açıklar.

## 📋 İçindekiler

1. [Genel Bakış](#genel-bakış)
2. [GATT Yapısı](#gatt-yapısı)
3. [Cihaz Bilgileri](#cihaz-bilgileri)
4. [Servisler ve Karakteristikler](#servisler-ve-karakteristikler)
5. [Client Entegrasyonu](#client-entegrasyonu)
6. [Event Dinleme](#event-dinleme)

---

## Genel Bakış

Bu uygulama, Lumohs BLE cihazını simüle eder ve aşağıdaki özellikleri sunar:

- ✅ Gerçek Lumohs GATT yapısına uygun servis ve karakteristikler
- ✅ LED kontrol simülasyonu (Red, Green, Blue, White)
- ✅ Session yönetimi (başlat/durdur)
- ✅ Event marker'lar (button press, light change, etc.)
- ✅ Telemetry data (session tick, session summary, event log)
- ✅ Battery level monitoring

**Kaynak Döküman:** `2025-10-30_Lumohs-BLE_GATT-Overview.pdf`

---

## GATT Yapısı

### Cihaz Adı Formatı

```
Lumohs-XXXX
```

`XXXX`: Son 2 byte MAC adresi (hexadecimal)

**Örnek:** `Lumohs-A3F2`

### Bluetooth Versiyonu

BLE 5.0

---

## Cihaz Bilgileri

| Property | Value |
|----------|-------|
| Manufacturer | Nano Surgical, Inc. |
| Model Number | NLS-XXXX |
| Hardware Revision | Rev A |
| Firmware Version | v0.0.0 |

---

## Servisler ve Karakteristikler

### 1. Generic Access Service
**UUID:** `0x1800`

Temel cihaz bağlantı bilgileri.

---

### 2. Device Information Service
**Service UUID:** `0x180A`

| Characteristic | UUID | Örnek Değer |
|----------------|------|-------------|
| Manufacturer Name String | `0x2A29` | "Nano Surgical, Inc." |
| Model Number String | `0x2A24` | "NLS-A3F2" |
| Hardware Revision String | `0x2A27` | "Rev A" |
| Firmware Revision String | `0x2A26` | "v0.0.0" |
| System ID | `0x2A23` | MAC Address |

---

### 3. Battery Service
**Service UUID:** `0x180F`

| Characteristic | UUID | Format | Properties | Açıklama |
|----------------|------|--------|------------|----------|
| Battery Level | `0x2A19` | Unsigned 8-bit | Read / Notify | Şarj yüzdesi (0-100%) |

**Örnek:**
```javascript
0x5A → 90% battery
```

---

### 4. Lumohs Control Service
**Service UUID:** `5a68a1ce-576d-4c22-97ae-ea4fce3cdeab`

Cihaz operasyonlarını kontrol etmek için kullanılır.

| Characteristic | UUID | Properties | Açıklama |
|----------------|------|------------|----------|
| Power Command | `25ff2598-b565-4a41-a358-6a8892513a87` | Write | Cihazı aç/kapat veya sleep modu |
| Light Command | `c434a138-ed2c-4c27-a479-c678ef511af8` | Write / Notify | LED renk ve parlaklık kontrolü |
| Session Control | `edee3136-43c1-4e76-9c21-7b88996cf1a3` | Write / Notify | Zamanlı session başlat/durdur |
| Event Marker | `5b0197f6-7ea4-4a3b-ae85-847dd004aa79` | Notify | Event bildirimleri (button press, vb.) |
| Admin Command | `a3a7c96d-4379-4da4-88d3-a4bcd20ad091` | Write | Gelişmiş yapılandırma |

#### Light Command Formatı

2 byte hex format: `0xTTBB`
- `TT`: Target LED (00=All Off, 01=Red, 02=Green, 03=Blue, 04=White)
- `BB`: Brightness (0x00-0x64, 0-100%)

**Örnekler:**

| Command (Hex) | Target LED | Brightness (%) | Açıklama |
|---------------|------------|----------------|----------|
| `0x0000` | All LEDs | 0 | Tüm LED'ler kapalı |
| `0x0164` | Red | 100 | Red LED %100 |
| `0x0232` | Green | 50 | Green LED %50 |
| `0x030A` | Blue | 10 | Blue LED %10 |
| `0x0464` | White | 100 | White LED %100 |

---

### 5. Lumohs Telemetry Service
**Service UUID:** `e68dceaf-7700-4210-98d9-a9b39c94792d`

Gerçek zamanlı durum verilerini sağlar.

| Characteristic | UUID | Properties | Veri Formatı |
|----------------|------|------------|--------------|
| Light Status | `55ef8434-2605-4ec1-b0d7-7f7567034501` | Notify | `{ value: 0x0164, hex: "0x0164" }` |
| Session Tick | `da7546ea-2853-4c42-b87c-561d10cb0c02` | Notify | `{ elapsed_ms: 30500, session_id: 7 }` |
| Session Summary | `37d7a1c2-759a-4876-b280-f816a8c0f7be` | Notify / Read | Session özet bilgileri |
| Event Log | `bfc16370-e2f1-460a-a774-89cf1a8ebb94` | Notify / Read | Event kayıtları |

#### Session Summary Formatı

```typescript
{
  session_id: number;
  duration_ms: number;
  avg_brightness: number;
  events_logged: number;
  completed: boolean;
}
```

**Örnek:**
```json
{
  "session_id": 7,
  "duration_ms": 600000,
  "avg_brightness": 68,
  "events_logged": 4,
  "completed": true
}
```

#### Event Log Formatı

```typescript
{
  timestamp_ms: number;
  event_type: string;
  value?: number;
}
```

**Event Types:**
- `BUTTON_PRESS`
- `POWER_ON`
- `POWER_OFF`
- `SESSION_START`
- `SESSION_END`
- `LIGHT_CHANGED`

**Örnek:**
```json
{
  "timestamp_ms": 31200,
  "event_type": "BUTTON_PRESS",
  "value": 2
}
```

---

## Client Entegrasyonu

Başka bir React Native uygulamasından bu simülatöre bağlanmak için:

### 1. Kütüphane Yükleyin

```bash
npm install react-native-ble-plx
```

### 2. Cihazı Tarayın

```javascript
import { BleManager } from 'react-native-ble-plx';

const manager = new BleManager();

manager.startDeviceScan(null, null, (error, device) => {
  if (error) {
    console.error(error);
    return;
  }
  
  // Lumohs cihazlarını filtrele
  if (device.name && device.name.startsWith('Lumohs-')) {
    console.log('Lumohs cihazı bulundu:', device.name);
    manager.stopDeviceScan();
    
    // Cihaza bağlan
    connectToDevice(device);
  }
});
```

### 3. Cihaza Bağlanın

```javascript
async function connectToDevice(device) {
  try {
    const connectedDevice = await device.connect();
    await connectedDevice.discoverAllServicesAndCharacteristics();
    
    console.log('Bağlantı başarılı!');
    
    // Servisleri listele
    const services = await connectedDevice.services();
    console.log('Servisler:', services.map(s => s.uuid));
    
    // Karakteristikleri dinlemeye başla
    setupNotifications(connectedDevice);
  } catch (error) {
    console.error('Bağlantı hatası:', error);
  }
}
```

### 4. Notification'ları Dinleyin

```javascript
const LUMOHS_TELEMETRY_SERVICE = 'e68dceaf-7700-4210-98d9-a9b39c94792d';
const SESSION_TICK_CHAR = 'da7546ea-2853-4c42-b87c-561d10cb0c02';
const EVENT_LOG_CHAR = 'bfc16370-e2f1-460a-a774-89cf1a8ebb94';

async function setupNotifications(device) {
  // Session Tick dinle
  device.monitorCharacteristicForService(
    LUMOHS_TELEMETRY_SERVICE,
    SESSION_TICK_CHAR,
    (error, characteristic) => {
      if (error) {
        console.error('Session tick error:', error);
        return;
      }
      
      // Base64'ten JSON'a dönüştür
      const value = atob(characteristic.value);
      const data = JSON.parse(value);
      
      console.log('Session Tick:', data);
      // { elapsed_ms: 5000, session_id: 1 }
    }
  );
  
  // Event Log dinle
  device.monitorCharacteristicForService(
    LUMOHS_TELEMETRY_SERVICE,
    EVENT_LOG_CHAR,
    (error, characteristic) => {
      if (error) {
        console.error('Event log error:', error);
        return;
      }
      
      const value = atob(characteristic.value);
      const data = JSON.parse(value);
      
      console.log('Event Log:', data);
      // { timestamp_ms: 1200, event_type: "BUTTON_PRESS", value: 1 }
    }
  );
}
```

### 5. LED Kontrolü

```javascript
const LUMOHS_CONTROL_SERVICE = '5a68a1ce-576d-4c22-97ae-ea4fce3cdeab';
const LIGHT_COMMAND_CHAR = 'c434a138-ed2c-4c27-a479-c678ef511af8';

async function setLED(device, target, brightness) {
  // target: 1=Red, 2=Green, 3=Blue, 4=White
  // brightness: 0-100
  
  const command = (target << 8) | brightness;
  const buffer = new ArrayBuffer(2);
  const view = new DataView(buffer);
  view.setUint16(0, command, false); // big-endian
  
  const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
  
  await device.writeCharacteristicWithResponseForService(
    LUMOHS_CONTROL_SERVICE,
    LIGHT_COMMAND_CHAR,
    base64
  );
  
  console.log(`LED ${target} set to ${brightness}%`);
}

// Kullanım
setLED(device, 1, 100); // Red LED %100
setLED(device, 2, 50);  // Green LED %50
```

---

## Event Dinleme

Simülatör, tüm event'leri aynı zamanda React Native EventEmitter üzerinden de yayınlar:

```javascript
import { DeviceEventEmitter } from 'react-native';

// Characteristic update'lerini dinle
DeviceEventEmitter.addListener('characteristicUpdate', (data) => {
  console.log('Characteristic güncellendi:', data);
  // {
  //   characteristic: 'bfc16370-e2f1-460a-a774-89cf1a8ebb94',
  //   data: { timestamp_ms: 1200, event_type: 'BUTTON_PRESS', value: 1 },
  //   timestamp: '2026-01-14T10:30:00.000Z'
  // }
});

// Spesifik bir characteristic'i dinle
const eventLogCharUUID = 'bfc16370-e2f1-460a-a774-89cf1a8ebb94';
DeviceEventEmitter.addListener(
  `characteristic:${eventLogCharUUID}`,
  (data) => {
    console.log('Event Log güncellendi:', data);
  }
);
```

---

## Uygulama Kullanımı

### 1. Simülatörü Başlatın

```bash
npx react-native run-ios
# veya
npx react-native run-android
```

### 2. Advertising'i Başlatın

Uygulamada "📡 Advertising Başlat" butonuna tıklayın.

### 3. Client Uygulamasından Bağlanın

Client uygulamanızda cihazı tarayın ve `Lumohs-XXXX` isimli cihaza bağlanın.

### 4. Event'leri Test Edin

Simülatördeki butonları kullanarak:
- LED'leri kontrol edin
- Session başlatın/durdurun
- Button press event'leri gönderin
- Battery seviyesini değiştirin

### 5. Client'ta Event'leri İzleyin

Client uygulamanızda notification'ları dinleyerek gerçek zamanlı event'leri görün.

---

## Örnek Kullanım Senaryosu

```javascript
// 1. Cihazı tara ve bağlan
const device = await scanAndConnect();

// 2. Notification'ları dinle
setupAllNotifications(device);

// 3. Session başlat (simülatörden)
// "▶️ Session Başlat" butonuna tıkla

// 4. LED'leri kontrol et (client'tan)
await setLED(device, 1, 100); // Red %100
await setLED(device, 2, 50);  // Green %50

// 5. Event'leri al
// Client uygulamanızda session tick ve event log notification'larını görürsünüz

// 6. Session durdur (simülatörden)
// "⏹️ Session Durdur" butonuna tıkla
// Session summary notification'ı alırsınız
```

---

## Notlar

⚠️ **Önemli:** Bu uygulama bir simülatördür. Gerçek BLE Peripheral implementasyonu için native kod gereklidir.

📝 **Event'ler:** Tüm event'ler hem BLE notification hem de React Native EventEmitter üzerinden yayınlanır.

🔋 **Battery:** Battery seviyesi simülatörde manuel olarak kontrol edilir.

⏱️ **Session Tick:** Session aktif olduğunda her saniye bir tick notification'ı gönderilir.

---

## Sorun Giderme

### Cihaz Bulunamıyor

1. Advertising'in başlatıldığından emin olun
2. Bluetooth izinlerinin verildiğini kontrol edin
3. Konum servislerinin açık olduğunu kontrol edin (Android)

### Notification Gelmiyor

1. Characteristic'e subscribe olduğunuzdan emin olun
2. Connection'ın aktif olduğunu kontrol edin
3. Console log'larını kontrol edin

### Bağlantı Kopuyor

1. Cihazlar arası mesafeyi azaltın
2. Bluetooth ayarlarını kontrol edin
3. Uygulamayı yeniden başlatın

---

## Referanslar

- [Lumohs BLE GATT Overview (PDF)](file://2025-10-30_Lumohs-BLE_GATT-Overview%20(1).pdf)
- [react-native-ble-plx Documentation](https://github.com/dotintent/react-native-ble-plx)
- [Bluetooth Low Energy GATT](https://www.bluetooth.com/specifications/gatt/)

---

**Son Güncelleme:** Ocak 2026  
**Versiyon:** 1.0
