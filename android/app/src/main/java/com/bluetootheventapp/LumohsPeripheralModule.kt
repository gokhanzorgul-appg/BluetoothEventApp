package com.bluetootheventapp

import android.bluetooth.*
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.content.Context
import android.os.ParcelUuid
import android.util.Base64
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.*

class LumohsPeripheralModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val context: ReactApplicationContext = reactContext
    private var bluetoothManager: BluetoothManager? = null
    private var bluetoothAdapter: BluetoothAdapter? = null
    private var bluetoothGattServer: BluetoothGattServer? = null
    private var bluetoothLeAdvertiser: BluetoothLeAdvertiser? = null
    
    private var deviceName: String = ""
    private var isAdvertising = false
    
    // GATT Services and Characteristics
    private lateinit var controlService: BluetoothGattService
    private lateinit var telemetryService: BluetoothGattService
    private lateinit var batteryService: BluetoothGattService
    
    private val subscribedDevices = mutableSetOf<BluetoothDevice>()
    
    /** PDF §13 read blob (16 bytes); updated by keyed writes */
    private val deviceConfigBlob = ByteArray(16)
    private val sessionSummaryBlob = ByteArray(32)
    
    // UUIDs
    companion object {
        private val CONTROL_SERVICE_UUID = UUID.fromString("5a68a1ce-576d-4c22-97ae-ea4fce3cdeab")
        private val TELEMETRY_SERVICE_UUID = UUID.fromString("e68dceaf-7700-4210-98d9-a9b39c94792d")
        private val BATTERY_SERVICE_UUID = UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb")
        
        // Control Characteristics
        private val POWER_COMMAND_UUID = UUID.fromString("25ff2598-b565-4a41-a358-6a8892513a87")
        private val LIGHT_COMMAND_UUID = UUID.fromString("c434a138-ed2c-4c27-a479-c678ef511af8")
        private val SESSION_CONTROL_UUID = UUID.fromString("edee3136-43c1-4e76-9c21-7b88996cf1a3")
        private val EVENT_MARKER_UUID = UUID.fromString("5b0197f6-7ea4-4a3b-ae85-847dd004aa79")
        private val DEVICE_CONFIG_UUID = UUID.fromString("a1b2c3d4-e5f6-7890-abcd-ef1234567890")
        
        // Telemetry Characteristics
        private val LIGHT_STATUS_UUID = UUID.fromString("55ef8434-2605-4ec1-b0d7-7f7567034501")
        private val SESSION_TICK_UUID = UUID.fromString("da7546ea-2853-4c42-b87c-561d10cb0c02")
        private val SESSION_SUMMARY_UUID = UUID.fromString("37d7a1c2-759a-4876-b280-f816a8c0f7be")
        private val EVENT_LOG_UUID = UUID.fromString("bfc16370-e2f1-460a-a774-89cf1a8ebb94")
        private val TILT_STATUS_UUID = UUID.fromString("e4b5c6d7-8f9a-0b1c-2d3e-4f5a6b7c8d9e")
        private val DEBUG_TX_UUID = UUID.fromString("d3a2f5e8-7b4c-4f1a-9e6d-8c2b1a0f3e5d")
        
        // Battery Characteristic
        private val BATTERY_LEVEL_UUID = UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb")
        
        // Descriptors
        private val CLIENT_CHARACTERISTIC_CONFIG_UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }
    
    init {
        // Generate device name
        val randomHex = String.format("%04X", Random().nextInt(0xFFFF))
        deviceName = "Lumohs-$randomHex"
        
        bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
        bluetoothAdapter = bluetoothManager?.adapter
        bluetoothLeAdvertiser = bluetoothAdapter?.bluetoothLeAdvertiser
        
        deviceConfigBlob.fill(0)
        deviceConfigBlob[2] = 10
        deviceConfigBlob[4] = 5
        
        // Initialize session summary blob (PDF §15: 32 bytes)
        sessionSummaryBlob.fill(0)
        val bootCount = (1..100).random()
        sessionSummaryBlob[0] = (bootCount and 0xFF).toByte()
        sessionSummaryBlob[1] = ((bootCount shr 8) and 0xFF).toByte()
        sessionSummaryBlob[2] = ((bootCount shr 16) and 0xFF).toByte()
        sessionSummaryBlob[3] = ((bootCount shr 24) and 0xFF).toByte()
    }
    
    override fun getName(): String {
        return "LumohsPeripheralManager"
    }
    
    @ReactMethod
    fun getDeviceName(promise: Promise) {
        promise.resolve(deviceName)
    }
    
    @ReactMethod
    fun startAdvertising(promise: Promise) {
        if (isAdvertising) {
            val result = Arguments.createMap()
            result.putBoolean("success", true)
            result.putString("message", "Already advertising")
            promise.resolve(result)
            return
        }
        
        if (bluetoothLeAdvertiser == null) {
            promise.reject("E_BLE", "BLE Advertiser not available")
            return
        }
        
        try {
            setupGattServer()
            startAdvertisingInternal()
            
            val result = Arguments.createMap()
            result.putBoolean("success", true)
            result.putString("deviceName", deviceName)
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("E_START", "Failed to start advertising: ${e.message}")
        }
    }
    
    @ReactMethod
    fun stopAdvertising(promise: Promise) {
        try {
            bluetoothLeAdvertiser?.stopAdvertising(advertiseCallback)
            isAdvertising = false
            
            sendEvent("onAdvertisingStopped", Arguments.createMap())
            
            val result = Arguments.createMap()
            result.putBoolean("success", true)
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("E_STOP", "Failed to stop advertising: ${e.message}")
        }
    }
    
    @ReactMethod
    fun isAdvertisingActive(promise: Promise) {
        val result = Arguments.createMap()
        result.putBoolean("isAdvertising", isAdvertising)
        promise.resolve(result)
    }
    
    @ReactMethod
    fun updateCharacteristic(
        serviceUUID: String,
        characteristicUUID: String,
        value: String,
        promise: Promise
    ) {
        try {
            val service = bluetoothGattServer?.getService(UUID.fromString(serviceUUID))
            val characteristic = service?.getCharacteristic(UUID.fromString(characteristicUUID))
            
            if (characteristic == null) {
                promise.reject("E_CHAR", "Characteristic not found")
                return
            }
            
            val data = try {
                Base64.decode(value, Base64.DEFAULT)
            } catch (_: IllegalArgumentException) {
                value.toByteArray(Charsets.UTF_8)
            }
            if (characteristic.uuid == SESSION_SUMMARY_UUID) {
                applySessionSummaryBlob(data)
            }
            characteristic.value = data
            
            // Notify subscribed devices
            for (device in subscribedDevices) {
                bluetoothGattServer?.notifyCharacteristicChanged(
                    device,
                    characteristic,
                    false
                )
            }
            
            val result = Arguments.createMap()
            result.putBoolean("success", true)
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("E_UPDATE", "Failed to update characteristic: ${e.message}")
        }
    }
    
    /** PDF §13 keyed writes */
    private fun applyDeviceConfigWrite(raw: ByteArray) {
        if (raw.size < 2) return
        when (raw[0].toInt() and 0xFF) {
            0x01 -> {
                deviceConfigBlob[0] = if (raw[1].toInt() != 0) 1 else 0
            }
            0x02 -> {
                if (raw.size < 4) return
                deviceConfigBlob[1] = raw[1]
                deviceConfigBlob[2] = raw[2]
                deviceConfigBlob[3] = if (raw[3].toInt() != 0) 1 else 0
            }
            0x03 -> {
                if (raw.size < 3) return
                var mins = (raw[1].toInt() and 0xFF) or ((raw[2].toInt() and 0xFF) shl 8)
                if (mins == 0) mins = 5
                deviceConfigBlob[4] = (mins and 0xFF).toByte()
                deviceConfigBlob[5] = ((mins shr 8) and 0xFF).toByte()
            }
        }
    }

    /** Mirrors JS simulator's PDF §15 32-byte Session Summary into native read responses. */
    private fun applySessionSummaryBlob(raw: ByteArray) {
        if (raw.size < 32) return
        raw.copyInto(sessionSummaryBlob, 0, 0, 32)
    }
    
    private fun setupGattServer() {
        bluetoothGattServer = bluetoothManager?.openGattServer(context, gattServerCallback)
        
        // Battery Service
        batteryService = BluetoothGattService(
            BATTERY_SERVICE_UUID,
            BluetoothGattService.SERVICE_TYPE_PRIMARY
        )
        
        val batteryLevelChar = BluetoothGattCharacteristic(
            BATTERY_LEVEL_UUID,
            BluetoothGattCharacteristic.PROPERTY_READ or BluetoothGattCharacteristic.PROPERTY_NOTIFY,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        batteryLevelChar.addDescriptor(createClientConfigDescriptor())
        batteryService.addCharacteristic(batteryLevelChar)
        
        // Control Service
        controlService = BluetoothGattService(
            CONTROL_SERVICE_UUID,
            BluetoothGattService.SERVICE_TYPE_PRIMARY
        )
        
        val powerCommandChar = BluetoothGattCharacteristic(
            POWER_COMMAND_UUID,
            BluetoothGattCharacteristic.PROPERTY_WRITE,
            BluetoothGattCharacteristic.PERMISSION_WRITE
        )
        
        val lightCommandChar = BluetoothGattCharacteristic(
            LIGHT_COMMAND_UUID,
            BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_NOTIFY,
            BluetoothGattCharacteristic.PERMISSION_WRITE
        )
        lightCommandChar.addDescriptor(createClientConfigDescriptor())
        
        val sessionControlChar = BluetoothGattCharacteristic(
            SESSION_CONTROL_UUID,
            BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_NOTIFY,
            BluetoothGattCharacteristic.PERMISSION_WRITE
        )
        sessionControlChar.addDescriptor(createClientConfigDescriptor())
        
        val eventMarkerChar = BluetoothGattCharacteristic(
            EVENT_MARKER_UUID,
            BluetoothGattCharacteristic.PROPERTY_NOTIFY,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        eventMarkerChar.addDescriptor(createClientConfigDescriptor())
        
        val deviceConfigChar = BluetoothGattCharacteristic(
            DEVICE_CONFIG_UUID,
            BluetoothGattCharacteristic.PROPERTY_READ or BluetoothGattCharacteristic.PROPERTY_WRITE,
            BluetoothGattCharacteristic.PERMISSION_READ or BluetoothGattCharacteristic.PERMISSION_WRITE
        )
        deviceConfigChar.value = deviceConfigBlob.copyOf()
        
        controlService.addCharacteristic(powerCommandChar)
        controlService.addCharacteristic(lightCommandChar)
        controlService.addCharacteristic(sessionControlChar)
        controlService.addCharacteristic(eventMarkerChar)
        controlService.addCharacteristic(deviceConfigChar)
        
        // Telemetry Service
        telemetryService = BluetoothGattService(
            TELEMETRY_SERVICE_UUID,
            BluetoothGattService.SERVICE_TYPE_PRIMARY
        )
        
        val lightStatusChar = BluetoothGattCharacteristic(
            LIGHT_STATUS_UUID,
            BluetoothGattCharacteristic.PROPERTY_NOTIFY,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        lightStatusChar.addDescriptor(createClientConfigDescriptor())
        
        val sessionTickChar = BluetoothGattCharacteristic(
            SESSION_TICK_UUID,
            BluetoothGattCharacteristic.PROPERTY_NOTIFY,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        sessionTickChar.addDescriptor(createClientConfigDescriptor())
        
        val sessionSummaryChar = BluetoothGattCharacteristic(
            SESSION_SUMMARY_UUID,
            BluetoothGattCharacteristic.PROPERTY_NOTIFY or BluetoothGattCharacteristic.PROPERTY_READ,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        sessionSummaryChar.addDescriptor(createClientConfigDescriptor())
        
        val eventLogChar = BluetoothGattCharacteristic(
            EVENT_LOG_UUID,
            BluetoothGattCharacteristic.PROPERTY_NOTIFY or BluetoothGattCharacteristic.PROPERTY_READ,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        eventLogChar.addDescriptor(createClientConfigDescriptor())

        val tiltStatusChar = BluetoothGattCharacteristic(
            TILT_STATUS_UUID,
            BluetoothGattCharacteristic.PROPERTY_NOTIFY or BluetoothGattCharacteristic.PROPERTY_READ,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        tiltStatusChar.addDescriptor(createClientConfigDescriptor())

        val debugTxChar = BluetoothGattCharacteristic(
            DEBUG_TX_UUID,
            BluetoothGattCharacteristic.PROPERTY_NOTIFY or BluetoothGattCharacteristic.PROPERTY_READ,
            BluetoothGattCharacteristic.PERMISSION_READ
        )
        debugTxChar.addDescriptor(createClientConfigDescriptor())
        
        telemetryService.addCharacteristic(lightStatusChar)
        telemetryService.addCharacteristic(sessionTickChar)
        telemetryService.addCharacteristic(sessionSummaryChar)
        telemetryService.addCharacteristic(eventLogChar)
        telemetryService.addCharacteristic(tiltStatusChar)
        telemetryService.addCharacteristic(debugTxChar)
        
        // Add services
        bluetoothGattServer?.addService(batteryService)
        bluetoothGattServer?.addService(controlService)
        bluetoothGattServer?.addService(telemetryService)
    }
    
    private fun createClientConfigDescriptor(): BluetoothGattDescriptor {
        return BluetoothGattDescriptor(
            CLIENT_CHARACTERISTIC_CONFIG_UUID,
            BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE
        ).apply {
            value = BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
        }
    }
    
    private fun startAdvertisingInternal() {
        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
            .setConnectable(true)
            .setTimeout(0)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
            .build()
        
        val data = AdvertiseData.Builder()
            .setIncludeDeviceName(true)
            .addServiceUuid(ParcelUuid(CONTROL_SERVICE_UUID))
            .addServiceUuid(ParcelUuid(TELEMETRY_SERVICE_UUID))
            .build()
        
        bluetoothAdapter?.name = deviceName
        bluetoothLeAdvertiser?.startAdvertising(settings, data, advertiseCallback)
    }
    
    private val advertiseCallback = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
            isAdvertising = true
            val event = Arguments.createMap()
            event.putString("deviceName", deviceName)
            sendEvent("onAdvertisingStarted", event)
        }
        
        override fun onStartFailure(errorCode: Int) {
            isAdvertising = false
            val event = Arguments.createMap()
            event.putString("error", "Failed to start advertising. Error code: $errorCode")
            sendEvent("onAdvertisingStarted", event)
        }
    }
    
    private val gattServerCallback = object : BluetoothGattServerCallback() {
        override fun onConnectionStateChange(device: BluetoothDevice?, status: Int, newState: Int) {
            val event = Arguments.createMap()
            event.putString("deviceId", device?.address)
            event.putInt("status", status)
            event.putInt("state", newState)
            
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                subscribedDevices.add(device!!)
                sendEvent("onDeviceConnected", event)
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                subscribedDevices.remove(device)
                sendEvent("onDeviceDisconnected", event)
            }
        }
        
        override fun onCharacteristicReadRequest(
            device: BluetoothDevice?,
            requestId: Int,
            offset: Int,
            characteristic: BluetoothGattCharacteristic?
        ) {
            val event = Arguments.createMap()
            event.putString("characteristicUUID", characteristic?.uuid.toString())
            sendEvent("onReadRequest", event)
            
            if (characteristic?.uuid == DEVICE_CONFIG_UUID) {
                val blob = deviceConfigBlob
                if (offset > blob.size) {
                    bluetoothGattServer?.sendResponse(
                        device,
                        requestId,
                        BluetoothGatt.GATT_INVALID_OFFSET,
                        offset,
                        null
                    )
                    return
                }
                val slice = blob.copyOfRange(offset, blob.size)
                bluetoothGattServer?.sendResponse(
                    device,
                    requestId,
                    BluetoothGatt.GATT_SUCCESS,
                    offset,
                    slice
                )
                return
            }
            
            // PDF §15 Session Summary
            if (characteristic?.uuid == SESSION_SUMMARY_UUID) {
                val blob = sessionSummaryBlob
                if (offset > blob.size) {
                    bluetoothGattServer?.sendResponse(
                        device,
                        requestId,
                        BluetoothGatt.GATT_INVALID_OFFSET,
                        offset,
                        null
                    )
                    return
                }
                val slice = blob.copyOfRange(offset, blob.size)
                bluetoothGattServer?.sendResponse(
                    device,
                    requestId,
                    BluetoothGatt.GATT_SUCCESS,
                    offset,
                    slice
                )
                return
            }
            
            bluetoothGattServer?.sendResponse(
                device,
                requestId,
                BluetoothGatt.GATT_SUCCESS,
                offset,
                characteristic?.value
            )
        }
        
        override fun onCharacteristicWriteRequest(
            device: BluetoothDevice?,
            requestId: Int,
            characteristic: BluetoothGattCharacteristic?,
            preparedWrite: Boolean,
            responseNeeded: Boolean,
            offset: Int,
            value: ByteArray?
        ) {
            val event = Arguments.createMap()
            event.putString("characteristicUUID", characteristic?.uuid.toString())
            event.putString("value", value?.let { Base64.encodeToString(it, Base64.NO_WRAP) } ?: "")
            
            if (characteristic?.uuid == DEVICE_CONFIG_UUID && value != null && offset == 0) {
                applyDeviceConfigWrite(value)
                characteristic.value = deviceConfigBlob.copyOf()
            }
            
            sendEvent("onWriteRequest", event)
            
            if (responseNeeded) {
                bluetoothGattServer?.sendResponse(
                    device,
                    requestId,
                    BluetoothGatt.GATT_SUCCESS,
                    offset,
                    value
                )
            }
        }
        
        override fun onDescriptorWriteRequest(
            device: BluetoothDevice?,
            requestId: Int,
            descriptor: BluetoothGattDescriptor?,
            preparedWrite: Boolean,
            responseNeeded: Boolean,
            offset: Int,
            value: ByteArray?
        ) {
            if (descriptor?.uuid == CLIENT_CHARACTERISTIC_CONFIG_UUID) {
                val event = Arguments.createMap()
                event.putString("characteristicUUID", descriptor.characteristic?.uuid.toString())
                
                if (value contentEquals BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) {
                    sendEvent("onSubscribed", event)
                } else if (value contentEquals BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE) {
                    sendEvent("onUnsubscribed", event)
                }
            }
            
            if (responseNeeded) {
                bluetoothGattServer?.sendResponse(
                    device,
                    requestId,
                    BluetoothGatt.GATT_SUCCESS,
                    offset,
                    value
                )
            }
        }
    }
    
    private fun sendEvent(eventName: String, params: WritableMap) {
        context
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }
}
