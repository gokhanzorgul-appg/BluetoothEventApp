//
//  LumohsPeripheralManager.swift
//  BluetoothEventApp
//
//  Lumohs BLE Peripheral Native Module for iOS
//

import Foundation
import CoreBluetooth

@objc(LumohsPeripheralManager)
class LumohsPeripheralManager: RCTEventEmitter, CBPeripheralManagerDelegate {
  
  private var peripheralManager: CBPeripheralManager!
  private var deviceName: String = ""
  
  // GATT Services
  private var controlService: CBMutableService!
  private var telemetryService: CBMutableService!
  private var batteryService: CBMutableService!
  private var deviceInfoService: CBMutableService!
  
  // Control Characteristics
  private var powerCommandChar: CBMutableCharacteristic!
  private var lightCommandChar: CBMutableCharacteristic!
  private var sessionControlChar: CBMutableCharacteristic!
  private var eventMarkerChar: CBMutableCharacteristic!
  private var adminCommandChar: CBMutableCharacteristic!
  private var deviceConfigChar: CBMutableCharacteristic!
  
  // Telemetry Characteristics
  private var lightStatusChar: CBMutableCharacteristic!
  private var sessionTickChar: CBMutableCharacteristic!
  private var sessionSummaryChar: CBMutableCharacteristic!
  private var eventLogChar: CBMutableCharacteristic!
  private var tiltStatusChar: CBMutableCharacteristic!
  private var debugTxChar: CBMutableCharacteristic!
  
  // Battery Characteristic
  private var batteryLevelChar: CBMutableCharacteristic!
  
  // State
  private var isAdvertising = false
  private var subscribedCentrals: Set<CBCentral> = []
  private var connectedCentrals: Set<CBCentral> = []
  private var centralSubscriptionCount: [String: Int] = [:]
  
  // Device Config (PDF §13) — 16-byte read blob; keyed writes update these fields
  private var buzzerMute: UInt8 = 0
  private var tiltTargetDeg: UInt8 = 0
  private var tiltToleranceDeg: UInt8 = 10
  private var tiltGuidanceEn: UInt8 = 0
  private var inactivityMin: UInt16 = 5
  
  // Session Summary state (PDF §15)
  private var bootCount: UInt32 = 0
  private var pagesWritten: UInt16 = 0
  private var pagesUnsynced: UInt16 = 0
  private var currentSessionId: UInt32 = 0
  private var sessionStartTimestamp: Date?
  private var sessionDurationMs: UInt32 = 0
  private var sessionState: UInt8 = 0 // 0=IDLE, 1=ARMED, 2=ACTIVE
  
  override init() {
    super.init()
    
    // Generate device name
    let randomHex = String(format: "%04X", arc4random_uniform(0xFFFF))
    self.deviceName = "Lumohs-\(randomHex)"
    
    // Initialize session summary state
    bootCount = UInt32.random(in: 1...100)
    
    // Initialize peripheral manager
    peripheralManager = CBPeripheralManager(delegate: self, queue: nil)
  }
  
  // MARK: - RCTEventEmitter
  
  override func supportedEvents() -> [String]! {
    return [
      "onPeripheralStateChange",
      "onAdvertisingStarted",
      "onAdvertisingStopped",
      "onSubscribed",
      "onUnsubscribed",
      "onReadRequest",
      "onWriteRequest",
      "onDeviceConnected",
      "onDeviceDisconnected"
    ]
  }
  
  override static func requiresMainQueueSetup() -> Bool {
    return true
  }
  
  // MARK: - Public Methods
  
  @objc func getDeviceName(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(deviceName)
  }
  
  @objc func startAdvertising(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard peripheralManager.state == .poweredOn else {
      reject("E_BLE_STATE", "Bluetooth is not powered on", nil)
      return
    }
    
    if isAdvertising {
      resolve(["success": true, "message": "Already advertising"])
      return
    }
    
    setupServices()
    
    let advertisementData: [String: Any] = [
      CBAdvertisementDataServiceUUIDsKey: [
        CBUUID(string: "5A68A1CE-576D-4C22-97AE-EA4FCE3CDEAB"), // Control Service
        CBUUID(string: "E68DCEAF-7700-4210-98D9-A9B39C94792D")  // Telemetry Service
      ],
      CBAdvertisementDataLocalNameKey: deviceName
    ]
    
    peripheralManager.startAdvertising(advertisementData)
    isAdvertising = true
    
    sendEvent(withName: "onAdvertisingStarted", body: ["deviceName": deviceName])
    resolve(["success": true, "deviceName": deviceName])
  }
  
  @objc func stopAdvertising(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    peripheralManager.stopAdvertising()
    isAdvertising = false
    
    sendEvent(withName: "onAdvertisingStopped", body: [:])
    resolve(["success": true])
  }
  
  @objc func isAdvertisingActive(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(["isAdvertising": isAdvertising])
  }
  
  @objc func updateCharacteristic(_ serviceUUID: String, characteristicUUID: String, value: String,
                                   resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let data: Data
    if let decoded = Data(base64Encoded: value, options: [.ignoreUnknownCharacters]), !decoded.isEmpty {
      data = decoded
    } else if let utf8 = value.data(using: .utf8) {
      data = utf8
    } else {
      reject("E_DATA", "Invalid data", nil)
      return
    }
    
    var characteristic: CBMutableCharacteristic?
    
    // Find the characteristic
    switch characteristicUUID.uppercased() {
    case "55EF8434-2605-4EC1-B0D7-7F7567034501":
      characteristic = lightStatusChar
    case "DA7546EA-2853-4C42-B87C-561D10CB0C02":
      characteristic = sessionTickChar
    case "37D7A1C2-759A-4876-B280-F816A8C0F7BE":
      characteristic = sessionSummaryChar
    case "BFC16370-E2F1-460A-A774-89CF1A8EBB94":
      characteristic = eventLogChar
    case "E4B5C6D7-8F9A-0B1C-2D3E-4F5A6B7C8D9E":
      characteristic = tiltStatusChar
    case "D3A2F5E8-7B4C-4F1A-9E6D-8C2B1A0F3E5D":
      characteristic = debugTxChar
    case "5B0197F6-7EA4-4A3B-AE85-847DD004AA79":
      characteristic = eventMarkerChar
    case "00002A19-0000-1000-8000-00805F9B34FB":
      characteristic = batteryLevelChar
    default:
      reject("E_CHAR", "Characteristic not found", nil)
      return
    }
    
    guard let char = characteristic else {
      reject("E_CHAR", "Characteristic not initialized", nil)
      return
    }
    
    // Update the value
    let success = peripheralManager.updateValue(data, for: char, onSubscribedCentrals: nil)
    
    if success {
      resolve(["success": true])
    } else {
      reject("E_UPDATE", "Failed to update characteristic", nil)
    }
  }
  
  // MARK: - CBPeripheralManagerDelegate
  
  func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
    var state = "unknown"
    
    switch peripheral.state {
    case .poweredOn:
      state = "poweredOn"
    case .poweredOff:
      state = "poweredOff"
    case .unsupported:
      state = "unsupported"
    case .unauthorized:
      state = "unauthorized"
    case .resetting:
      state = "resetting"
    default:
      state = "unknown"
    }
    
    sendEvent(withName: "onPeripheralStateChange", body: ["state": state])
  }
  
  func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
    if let error = error {
      print("Error starting advertising: \(error.localizedDescription)")
      sendEvent(withName: "onAdvertisingStarted", body: ["error": error.localizedDescription])
    }
  }
  
  func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, 
                        didSubscribeTo characteristic: CBCharacteristic) {
    subscribedCentrals.insert(central)
    
    let centralId = central.identifier.uuidString
    let currentCount = centralSubscriptionCount[centralId] ?? 0
    centralSubscriptionCount[centralId] = currentCount + 1
    
    // First subscription means device connected
    if currentCount == 0 {
      connectedCentrals.insert(central)
      sendEvent(withName: "onDeviceConnected", body: [
        "deviceId": centralId,
        "status": 0,
        "state": 2  // STATE_CONNECTED
      ])
    }
    
    sendEvent(withName: "onSubscribed", body: [
      "centralId": centralId,
      "characteristicUUID": characteristic.uuid.uuidString
    ])
  }
  
  func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, 
                        didUnsubscribeFrom characteristic: CBCharacteristic) {
    let centralId = central.identifier.uuidString
    let currentCount = centralSubscriptionCount[centralId] ?? 0
    let newCount = max(0, currentCount - 1)
    
    if newCount > 0 {
      centralSubscriptionCount[centralId] = newCount
    } else {
      centralSubscriptionCount.removeValue(forKey: centralId)
      subscribedCentrals.remove(central)
      
      // No more subscriptions for this central, consider it disconnected
      if connectedCentrals.contains(central) {
        connectedCentrals.remove(central)
        sendEvent(withName: "onDeviceDisconnected", body: [
          "deviceId": centralId,
          "status": 0,
          "state": 0  // STATE_DISCONNECTED
        ])
      }
    }
    
    sendEvent(withName: "onUnsubscribed", body: [
      "centralId": centralId,
      "characteristicUUID": characteristic.uuid.uuidString
    ])
  }
  
  func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
    sendEvent(withName: "onReadRequest", body: [
      "characteristicUUID": request.characteristic.uuid.uuidString
    ])
    
    // PDF §13 Device Config — always return 16-byte packed blob (even if characteristic.value is nil)
    if request.characteristic.uuid == CBUUID(string: "A1B2C3D4-E5F6-7890-ABCD-EF1234567890") {
      let blob = request.characteristic.value ?? buildDeviceConfigReadBlob()
      let offset = request.offset
      if offset > blob.count {
        peripheralManager.respond(to: request, withResult: .invalidOffset)
        return
      }
      request.value = blob.subdata(in: offset..<blob.count)
      peripheralManager.respond(to: request, withResult: .success)
      return
    }
    
    // PDF §15 Session Summary — always return 32-byte packed blob (even if characteristic.value is nil)
    if request.characteristic.uuid == CBUUID(string: "37D7A1C2-759A-4876-B280-F816A8C0F7BE") {
      let blob = request.characteristic.value ?? buildSessionSummaryReadBlob()
      let offset = request.offset
      if offset > blob.count {
        peripheralManager.respond(to: request, withResult: .invalidOffset)
        return
      }
      request.value = blob.subdata(in: offset..<blob.count)
      peripheralManager.respond(to: request, withResult: .success)
      return
    }
    
    // Other characteristics: use cached value if present
    if let value = request.characteristic.value {
      request.value = value
      peripheralManager.respond(to: request, withResult: .success)
    } else {
      peripheralManager.respond(to: request, withResult: .attributeNotFound)
    }
  }
  
  func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
    for request in requests {
      guard let value = request.value else { continue }
      
      // Handle Device Config writes (PDF §13)
      if request.characteristic.uuid == CBUUID(string: "A1B2C3D4-E5F6-7890-ABCD-EF1234567890") {
        applyDeviceConfigWrite(value)
        deviceConfigChar.value = nil
      }
      
      // Handle Session Control writes to update session summary state
      if request.characteristic.uuid == CBUUID(string: "EDEE3136-43C1-4E76-9C21-7B88996CF1A3") && value.count > 0 {
        let command = value[0]
        if command == 0x01 && value.count >= 9 {
          // Session START
          let sessionIdBytes = value.subdata(in: 1..<5)
          currentSessionId = sessionIdBytes.withUnsafeBytes { $0.load(as: UInt32.self) }
          sessionState = 2 // ACTIVE
          sessionStartTimestamp = Date()
          sessionDurationMs = 0
        } else if command == 0x02 {
          // Session STOP
          if let startTime = sessionStartTimestamp {
            sessionDurationMs = UInt32(Date().timeIntervalSince(startTime) * 1000)
          }
          sessionState = 0 // IDLE
          sessionStartTimestamp = nil
        }
      }
      
      sendEvent(withName: "onWriteRequest", body: [
        "characteristicUUID": request.characteristic.uuid.uuidString,
        "value": value.base64EncodedString()
      ])
      
      peripheralManager.respond(to: request, withResult: .success)
    }
  }
  
  // MARK: - Private Methods
  
  private func setupServices() {
    // Battery Service
    batteryService = CBMutableService(
      type: CBUUID(string: "0000180F-0000-1000-8000-00805F9B34FB"),
      primary: true
    )
    
    batteryLevelChar = CBMutableCharacteristic(
      type: CBUUID(string: "00002A19-0000-1000-8000-00805F9B34FB"),
      properties: [.read, .notify],
      value: nil,
      permissions: [.readable]
    )
    
    batteryService.characteristics = [batteryLevelChar]
    
    // Lumohs Control Service
    controlService = CBMutableService(
      type: CBUUID(string: "5A68A1CE-576D-4C22-97AE-EA4FCE3CDEAB"),
      primary: true
    )
    
    powerCommandChar = CBMutableCharacteristic(
      type: CBUUID(string: "25FF2598-B565-4A41-A358-6A8892513A87"),
      properties: [.write],
      value: nil,
      permissions: [.writeable]
    )
    
    lightCommandChar = CBMutableCharacteristic(
      type: CBUUID(string: "C434A138-ED2C-4C27-A479-C678EF511AF8"),
      properties: [.write, .writeWithoutResponse, .notify],
      value: nil,
      permissions: [.writeable]
    )
    
    sessionControlChar = CBMutableCharacteristic(
      type: CBUUID(string: "EDEE3136-43C1-4E76-9C21-7B88996CF1A3"),
      properties: [.write, .notify],
      value: nil,
      permissions: [.writeable]
    )
    
    eventMarkerChar = CBMutableCharacteristic(
      type: CBUUID(string: "5B0197F6-7EA4-4A3B-AE85-847DD004AA79"),
      properties: [.notify],
      value: nil,
      permissions: [.readable]
    )

    adminCommandChar = CBMutableCharacteristic(
      type: CBUUID(string: "A3A7C96D-4379-4DA4-88D3-A4BCD20AD091"),
      properties: [.write],
      value: nil,
      permissions: [.writeable]
    )

    deviceConfigChar = CBMutableCharacteristic(
      type: CBUUID(string: "A1B2C3D4-E5F6-7890-ABCD-EF1234567890"),
      properties: [.write, .read],
      value: nil,
      permissions: [.writeable, .readable]
    )
    
    controlService.characteristics = [
      powerCommandChar,
      lightCommandChar,
      sessionControlChar,
      eventMarkerChar,
      adminCommandChar,
      deviceConfigChar
    ]
    
    // Lumohs Telemetry Service
    telemetryService = CBMutableService(
      type: CBUUID(string: "E68DCEAF-7700-4210-98D9-A9B39C94792D"),
      primary: true
    )
    
    lightStatusChar = CBMutableCharacteristic(
      type: CBUUID(string: "55EF8434-2605-4EC1-B0D7-7F7567034501"),
      properties: [.notify],
      value: nil,
      permissions: [.readable]
    )
    
    sessionTickChar = CBMutableCharacteristic(
      type: CBUUID(string: "DA7546EA-2853-4C42-B87C-561D10CB0C02"),
      properties: [.notify],
      value: nil,
      permissions: [.readable]
    )
    
    sessionSummaryChar = CBMutableCharacteristic(
      type: CBUUID(string: "37D7A1C2-759A-4876-B280-F816A8C0F7BE"),
      properties: [.notify, .read],
      value: nil,
      permissions: [.readable]
    )
    
    eventLogChar = CBMutableCharacteristic(
      type: CBUUID(string: "BFC16370-E2F1-460A-A774-89CF1A8EBB94"),
      properties: [.notify, .read],
      value: nil,
      permissions: [.readable]
    )

    tiltStatusChar = CBMutableCharacteristic(
      type: CBUUID(string: "E4B5C6D7-8F9A-0B1C-2D3E-4F5A6B7C8D9E"),
      properties: [.notify, .read],
      value: nil,
      permissions: [.readable]
    )

    debugTxChar = CBMutableCharacteristic(
      type: CBUUID(string: "D3A2F5E8-7B4C-4F1A-9E6D-8C2B1A0F3E5D"),
      properties: [.notify],
      value: nil,
      permissions: [.readable]
    )
    
    telemetryService.characteristics = [
      lightStatusChar,
      sessionTickChar,
      sessionSummaryChar,
      eventLogChar,
      tiltStatusChar,
      debugTxChar
    ]
    
    // Add services to peripheral manager
    peripheralManager.add(batteryService)
    peripheralManager.add(controlService)
    peripheralManager.add(telemetryService)
  }
  
  /// PDF §13 read format (16 bytes LE where applicable)
  private func buildDeviceConfigReadBlob() -> Data {
    var d = Data(count: 16)
    d[0] = buzzerMute != 0 ? 1 : 0
    d[1] = tiltTargetDeg
    d[2] = tiltToleranceDeg
    d[3] = tiltGuidanceEn
    d[4] = UInt8(inactivityMin & 0xFF)
    d[5] = UInt8((inactivityMin >> 8) & 0xFF)
    return d
  }
  
  /// PDF §13 write format (keyed, min 2 bytes)
  private func applyDeviceConfigWrite(_ value: Data) {
    guard value.count >= 2 else { return }
    let key = value[0]
    switch key {
    case 0x01:
      buzzerMute = value[1] != 0 ? 1 : 0
    case 0x02:
      if value.count >= 4 {
        tiltTargetDeg = value[1]
        tiltToleranceDeg = value[2]
        tiltGuidanceEn = value[3] != 0 ? 1 : 0
      }
    case 0x03:
      if value.count >= 3 {
        var mins = UInt16(value[1]) | (UInt16(value[2]) << 8)
        if mins == 0 { mins = 5 }
        inactivityMin = mins
      }
    default:
      break
    }
  }
  
  /// PDF §15 read format (32 bytes LE)
  private func buildSessionSummaryReadBlob() -> Data {
    var d = Data(count: 32)
    
    // Calculate current duration if session is active
    var currentDuration = sessionDurationMs
    if sessionState == 2, let startTime = sessionStartTimestamp {
      currentDuration = UInt32(Date().timeIntervalSince(startTime) * 1000)
    }
    
    // boot_count (4 bytes LE)
    d[0] = UInt8(bootCount & 0xFF)
    d[1] = UInt8((bootCount >> 8) & 0xFF)
    d[2] = UInt8((bootCount >> 16) & 0xFF)
    d[3] = UInt8((bootCount >> 24) & 0xFF)
    // pages_written (2 bytes LE)
    d[4] = UInt8(pagesWritten & 0xFF)
    d[5] = UInt8((pagesWritten >> 8) & 0xFF)
    // pages_available (2 bytes LE) — assume 1904 total
    let pagesAvailable = 1904 - pagesWritten
    d[6] = UInt8(pagesAvailable & 0xFF)
    d[7] = UInt8((pagesAvailable >> 8) & 0xFF)
    // pages_unsynced (2 bytes LE)
    d[8] = UInt8(pagesUnsynced & 0xFF)
    d[9] = UInt8((pagesUnsynced >> 8) & 0xFF)
    // session_state (1 byte)
    d[10] = sessionState
    // session_id (4 bytes LE)
    d[11] = UInt8(currentSessionId & 0xFF)
    d[12] = UInt8((currentSessionId >> 8) & 0xFF)
    d[13] = UInt8((currentSessionId >> 16) & 0xFF)
    d[14] = UInt8((currentSessionId >> 24) & 0xFF)
    // duration_ms (4 bytes LE) — current if active, final if idle
    d[15] = UInt8(currentDuration & 0xFF)
    d[16] = UInt8((currentDuration >> 8) & 0xFF)
    d[17] = UInt8((currentDuration >> 16) & 0xFF)
    d[18] = UInt8((currentDuration >> 24) & 0xFF)
    // debug_mode (1 byte)
    d[19] = 0
    // bytes 20-31: reserved (zeros)
    return d
  }
}
