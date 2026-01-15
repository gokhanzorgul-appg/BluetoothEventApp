# Bluetooth Event Dokümantasyonu

Bu uygulama, React Native projeleri arasında Bluetooth event'lerini göndermek için kullanılır.

## Event Tipleri

Uygulama aşağıdaki event tiplerini desteklemektedir:

### 1. CONNECTION_STATUS
**Event Adı:** `bluetooth:connectionStatus`

Cihaz bağlantı durumunu bildirir.

**Payload:**
```javascript
{
  isConnected: boolean,
  deviceId: string,
  deviceName: string,
  timestamp: string (ISO 8601)
}
```

**Örnek:**
```javascript
{
  isConnected: true,
  deviceId: "MOCK_DEVICE_ID",
  deviceName: "Test Cihazı",
  timestamp: "2026-01-14T10:30:00.000Z"
}
```

---

### 2. DEVICE_FOUND
**Event Adı:** `bluetooth:deviceFound`

Bluetooth taraması sırasında yeni bir cihaz bulunduğunda tetiklenir.

**Payload:**
```javascript
{
  deviceId: string,
  deviceName: string,
  rssi: number,
  timestamp: string (ISO 8601)
}
```

**Örnek:**
```javascript
{
  deviceId: "DEVICE_542",
  deviceName: "Bluetooth Cihaz 42",
  rssi: -75,
  timestamp: "2026-01-14T10:30:00.000Z"
}
```

---

### 3. DATA_RECEIVED
**Event Adı:** `bluetooth:dataReceived`

Bağlı cihazdan veri alındığında tetiklenir.

**Payload:**
```javascript
{
  deviceId: string,
  data: object,
  timestamp: string (ISO 8601)
}
```

**Örnek:**
```javascript
{
  deviceId: "MOCK_DEVICE_ID",
  data: {
    temperature: "24.5",
    humidity: "65.2",
    battery: 87
  },
  timestamp: "2026-01-14T10:30:00.000Z"
}
```

---

### 4. SCAN_STARTED
**Event Adı:** `bluetooth:scanStarted`

Bluetooth taraması başlatıldığında tetiklenir.

**Payload:**
```javascript
{
  scanMode: string,
  timestamp: string (ISO 8601)
}
```

**Örnek:**
```javascript
{
  scanMode: "lowLatency",
  timestamp: "2026-01-14T10:30:00.000Z"
}
```

---

### 5. SCAN_STOPPED
**Event Adı:** `bluetooth:scanStopped`

Bluetooth taraması durdurulduğunda tetiklenir.

**Payload:**
```javascript
{
  timestamp: string (ISO 8601)
}
```

---

### 6. DEVICE_CONNECTED
**Event Adı:** `bluetooth:deviceConnected`

Bir cihaza başarıyla bağlanıldığında tetiklenir.

**Payload:**
```javascript
{
  deviceId: string,
  deviceName: string,
  timestamp: string (ISO 8601)
}
```

---

### 7. DEVICE_DISCONNECTED
**Event Adı:** `bluetooth:deviceDisconnected`

Cihaz bağlantısı kesildiğinde tetiklenir.

**Payload:**
```javascript
{
  deviceId: string,
  timestamp: string (ISO 8601)
}
```

---

### 8. ERROR_OCCURRED
**Event Adı:** `bluetooth:errorOccurred`

Bir hata oluştuğunda tetiklenir.

**Payload:**
```javascript
{
  errorCode: string,
  errorMessage: string,
  deviceId?: string,
  timestamp: string (ISO 8601)
}
```

**Örnek:**
```javascript
{
  errorCode: "CONNECTION_TIMEOUT",
  errorMessage: "Cihaza bağlanılamadı",
  deviceId: "MOCK_DEVICE_ID",
  timestamp: "2026-01-14T10:30:00.000Z"
}
```

---

## Event'leri Dinleme

Başka bir React Native projesinde bu event'leri dinlemek için:

```javascript
import { DeviceEventEmitter } from 'react-native';

// Event dinleyici ekle
const subscription = DeviceEventEmitter.addListener(
  'bluetooth:connectionStatus',
  (data) => {
    console.log('Bağlantı durumu:', data);
  }
);

// Temizlik
subscription.remove();
```

### Tüm Event'leri Dinleme Örneği

```javascript
import { useEffect } from 'react';
import { DeviceEventEmitter } from 'react-native';

function MyComponent() {
  useEffect(() => {
    const subscriptions = [
      DeviceEventEmitter.addListener('bluetooth:connectionStatus', (data) => {
        console.log('Bağlantı durumu değişti:', data);
      }),
      
      DeviceEventEmitter.addListener('bluetooth:deviceFound', (data) => {
        console.log('Cihaz bulundu:', data);
      }),
      
      DeviceEventEmitter.addListener('bluetooth:dataReceived', (data) => {
        console.log('Veri alındı:', data);
      }),
      
      DeviceEventEmitter.addListener('bluetooth:errorOccurred', (data) => {
        console.error('Hata oluştu:', data);
      }),
    ];

    // Temizlik
    return () => {
      subscriptions.forEach(sub => sub.remove());
    };
  }, []);

  return <YourComponent />;
}
```

## Notlar

- Tüm event'ler `timestamp` alanı içerir (ISO 8601 formatında)
- Event'ler `DeviceEventEmitter` üzerinden gönderilir
- Bu uygulama test amaçlı mock veriler gönderir
- Gerçek Bluetooth entegrasyonu için `react-native-ble-plx` kütüphanesi kullanılmaktadır
