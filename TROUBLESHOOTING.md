# Troubleshooting Guide - BluetoothEventApp

## Crash on Button Click

If the app crashes when clicking buttons (Start Advertising, Battery buttons, etc.), follow these debugging steps:

### 1. Check Console Logs

The app now has extensive error logging. Check the logs for:

```
[NativeModule] Initializing NativeLumohsPeripheral...
[NativeModule] LumohsPeripheralManager: EXISTS or NULL
```

If you see `NULL`, the native module is not properly linked.

### 2. Native Module Not Found

**Symptoms:**
- App crashes on button click
- Console shows: `LumohsPeripheralManager native module not found!`

**Solution:**

```bash
# Clean and reinstall
cd ios
rm -rf Pods Podfile.lock build
pod install
cd ..

# Clean React Native cache
npx react-native start --reset-cache

# Rebuild
npx react-native run-ios --device
```

### 3. Bridging Header Issues

**Check:**
1. `ios/BluetoothEventApp/BluetoothEventApp-Bridging-Header.h` exists
2. Contains:
```objc
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
```

3. In Xcode, check Build Settings:
   - Search for "Bridging Header"
   - Value should be: `BluetoothEventApp/BluetoothEventApp-Bridging-Header.h`

### 4. Swift File Compilation

**Check in Xcode:**
1. Open `ios/BluetoothEventApp.xcworkspace`
2. Go to Build Phases
3. Verify `LumohsPeripheralManager.swift` is in "Compile Sources"
4. Verify `LumohsPeripheralManager.m` is in "Compile Sources"

### 5. Check Error Messages

All errors now show in:
- **Console logs** with full stack traces
- **Alert dialogs** with error messages

Look for patterns like:
```
[Peripheral] Error message: ...
[Peripheral] Error stack: ...
[NativeModule] Error code: ...
```

### 6. Bluetooth Permissions

**iOS (Info.plist):**
```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>Bluetooth cihazlarıyla iletişim kurmak için izin gereklidir</string>
<key>NSBluetoothPeripheralUsageDescription</key>
<string>Bluetooth cihazlarına bağlanmak için izin gereklidir</string>
```

**Check:**
- Settings > Privacy > Bluetooth > BluetoothEventApp: Should be ON

### 7. Build Issues

**Clean build:**

```bash
# iOS
cd ios
xcodebuild clean
pod deintegrate
pod install
cd ..

# Or use Xcode
# Product > Clean Build Folder (Shift+Cmd+K)
```

### 8. Check Available Modules

When app starts, console shows:
```
[NativeModule] Available modules: ...
```

Look for `LumohsPeripheralManager` in the list.

### 9. Test on Real Device

**Important:** BLE Peripheral ONLY works on real devices, NOT simulators.

```bash
# Run on connected device
npx react-native run-ios --device
```

### 10. Common Error Messages

#### "Native module not available"
- Native module not linked
- Run `pod install`
- Rebuild app

#### "Bluetooth is not powered on"
- Enable Bluetooth in Settings
- Grant Bluetooth permissions

#### "E_BLE_STATE"
- Bluetooth hardware issue
- Restart device
- Check Settings > Bluetooth

### Debug Checklist

- [ ] Ran `pod install` in ios folder
- [ ] Cleaned and rebuilt project
- [ ] Testing on real device (not simulator)
- [ ] Bluetooth is enabled
- [ ] App has Bluetooth permissions
- [ ] Bridging header is properly configured
- [ ] Swift files are in Compile Sources
- [ ] Console shows native module as "EXISTS"
- [ ] No TypeScript/lint errors

### Still Having Issues?

1. **Check full console output** - All errors are logged with details
2. **Check Alert messages** - Error dialogs show what failed
3. **Share logs** - Send console output for analysis

### Detailed Logging

The app now logs:
- ✅ Every native module call
- ✅ Method parameters
- ✅ Return values
- ✅ Full error messages
- ✅ Error stacks
- ✅ Module availability

Example log sequence for button click:
```
[App] Draining battery: 100% → 90%
[Peripheral] Setting battery level to 90%
[Peripheral] Native module available: true
[Peripheral] Calling native updateBatteryLevel...
[NativeModule] Updating battery level to: 90
[NativeModule] Calling updateBatteryLevel...
[NativeModule] updateBatteryLevel returned: {"success":true,"level":90}
[Peripheral] Battery level update result: {"success":true,"level":90}
[Peripheral] Battery level updated in native module successfully
[Peripheral] Battery level changed event emitted
```

If you see a break in this sequence, that's where the error occurs.

### Contact

If none of these solutions work, provide:
1. Full console output
2. Error message from Alert
3. iOS version
4. Device model
5. Xcode version
