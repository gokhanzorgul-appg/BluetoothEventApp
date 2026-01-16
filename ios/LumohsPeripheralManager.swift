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
  
  // Telemetry Characteristics
  private var lightStatusChar: CBMutableCharacteristic!
  private var sessionTickChar: CBMutableCharacteristic!
  private var sessionSummaryChar: CBMutableCharacteristic!
  private var eventLogChar: CBMutableCharacteristic!
  
  // Battery Characteristic
  private var batteryLevelChar: CBMutableCharacteristic!
  
  // State
  private var isAdvertising = false
  private var subscribedCentrals: Set<CBCentral> = []
  private var connectedCentrals: Set<CBCentral> = []
  private var centralSubscriptionCount: [String: Int] = [:]
  
  override init() {
    super.init()
    
    // Generate device name
    let randomHex = String(format: "%04X", arc4random_uniform(0xFFFF))
    self.deviceName = "Lumohs-\(randomHex)"
    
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
    guard let data = value.data(using: .utf8) else {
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
    
    // Handle read request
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
      properties: [.write, .notify],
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
    
    controlService.characteristics = [
      powerCommandChar,
      lightCommandChar,
      sessionControlChar,
      eventMarkerChar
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
    
    telemetryService.characteristics = [
      lightStatusChar,
      sessionTickChar,
      sessionSummaryChar,
      eventLogChar
    ]
    
    // Add services to peripheral manager
    peripheralManager.add(batteryService)
    peripheralManager.add(controlService)
    peripheralManager.add(telemetryService)
  }
}
