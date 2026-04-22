import React, { useState, useEffect, useCallback, useRef } from 'react';
import { DeviceContext } from '../../context/DeviceContext';
import {
  getDevicesByUser,
  createDevice,
  deleteDevice,
} from '../api/devices';
import {
  createTreatment,
  updatePreTreatment,
  uploadTreatmentPhoto,
  postAnalyzeTreatment,
  cancelTreatment,
  completeTreatment,
  getTreatmentStats,
} from '../api/treatments';
import { saveTelemetry } from '../api/telemetry';
import {
  getCorneocytesLeaderboard,
  getImprovementLeaderboard,
} from '../api/leaderboard';
import { useAppContext } from '../../context/AppContext';
import {
  DEVICE_STATUS,
  LEADERBOARD_METRICS,
  LEADERBOARD_PERIODS,
} from '../../constants/constants';
import { getLeaderboardDateRange } from '../../services/helper';
import {
  connectFlow,
  readDeviceInformation,
  disconnectDevice as disconnectDeviceService,
  stopScan,
  scanForDevices,
  scanForSpecificDevice,
  connectToDevice,
  checkPermissions,
  waitForBluetoothOn,
  listenDisconnect,
  resetBleState,
  getConnectedDevices,
  isDeviceConnected,
} from '../../services/bleService';
import * as BleAnalytics from '../analytics/bleAnalytics';

// Connection status states
const CONNECTION_STATUS = {
  IDLE: 'idle',
  SCANNING: 'scanning',
  CONNECTING: 'connecting',
  READING_INFO: 'reading_info',
  BINDING: 'binding',
  DISCONNECTING: 'disconnecting',
  ERROR: 'error',
};

export default function DeviceProvider({ children }) {
  const { user } = useAppContext();
  const [devices, setDevices] = useState([]);
  const [deviceConnected, setDeviceConnected] = useState(null);
  const [connectedDevice, setConnectedDevice] = useState(null);
  const [bleConnected, setBleConnected] = useState(false); // Track actual BLE connection
  const [connectionStatus, setConnectionStatus] = useState(CONNECTION_STATUS.IDLE);
  const [connectionError, setConnectionError] = useState(null);
  const [discoveredDevices, setDiscoveredDevices] = useState([]); // BLE devices found during scan
  const [isLoading, setIsLoading] = useState(false);
  const [isCreatingDevice, setIsCreatingDevice] = useState(false);
  const [currentTreatment, setCurrentTreatment] = useState(null);
  const [isCreatingTreatment, setIsCreatingTreatment] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isAnalyzingPostPhoto, setIsAnalyzingPostPhoto] = useState(false);
  const [isCancellingSession, setIsCancellingSession] = useState(false);
  const [bleTester, setBleTester] = useState(true);

  const subscriptionsRef = useRef([]);
  const disconnectUnsubRef = useRef(null);

  const [leaderboardData, setLeaderboardData] = useState({
    [LEADERBOARD_METRICS.CORNEOCYTES_REMOVED]: {
      [LEADERBOARD_PERIODS.THIS_MONTH]: [],
      [LEADERBOARD_PERIODS.ALL_TIME]: [],
    },
    [LEADERBOARD_METRICS.MOST_IMPROVEMENT]: {
      [LEADERBOARD_PERIODS.THIS_MONTH]: [],
      [LEADERBOARD_PERIODS.ALL_TIME]: [],
    },
  });
  const [isLoadingLeaderboard, setIsLoadingLeaderboard] = useState(false);
  const [treatmentStats, setTreatmentStats] = useState(null);

  const enableBleTester = () => {
    setBleTester(true);
  };

  const disableBleTester = () => {
    setBleTester(false);
  };

  const normalizeDeviceModel = model => {
    const allowedModels = ['PRO-GEN2', 'SINGLE-USE'];
    const normalizedModel = `${model || ''}`.trim().toUpperCase();
    if (allowedModels.includes(normalizedModel)) {
      return normalizedModel;
    }
    return 'PRO-GEN2';
  };

  const buildDeviceDataFromBle = (device, deviceInfo = {}) => {
    const { hardware, manufacturer, model, name: systemName } = deviceInfo;
    const bleDeviceId = device?.id || '';
    const advertisingName = device?.localName || device?.name || systemName;
    const stableSerialSource = hardware || bleDeviceId || advertisingName || Date.now();
    const cleanedSerialSource = `${stableSerialSource}`.replace(/\s+/g, '_');
    return {
      device_serial: `LUMOHS_${cleanedSerialSource}`,
      device_model: normalizeDeviceModel(model),
      nickname: advertisingName || 'Lumohs Device',
      bluetooth_mac: bleDeviceId || manufacturer || 'UNKNOWN_BLE_DEVICE',
      connection_mode: 'BLE',
    };
  };

  // Match a BLE device to an existing user device by priority:
  // ble_device_id (most reliable) → bluetooth_mac → device_serial
  const findExistingDevice = (deviceList, bleDeviceId, deviceData) => {
    if (!Array.isArray(deviceList) || deviceList.length === 0) return null;
    return deviceList.find(d => {
      const sameBleId = !!d?.ble_device_id && !!bleDeviceId && d.ble_device_id === bleDeviceId;
      const sameMac =
        !!d?.bluetooth_mac &&
        !!deviceData?.bluetooth_mac &&
        deviceData.bluetooth_mac !== 'UNKNOWN_BLE_DEVICE' &&
        d.bluetooth_mac === deviceData.bluetooth_mac;
      const sameSerial =
        !!d?.device_serial &&
        !!deviceData?.device_serial &&
        d.device_serial === deviceData.device_serial;
      return sameBleId || sameMac || sameSerial;
    }) || null;
  };

  // Add or update a device in the devices list (no duplicate prepend)
  const upsertConnectedDevice = deviceWithBleInfo => {
    setDevices(prevDevices => {
      const index = prevDevices.findIndex(d =>
        d.id === deviceWithBleInfo.id ||
        (d.device_serial && d.device_serial === deviceWithBleInfo.device_serial) ||
        (d.bluetooth_mac &&
          deviceWithBleInfo.bluetooth_mac !== 'UNKNOWN_BLE_DEVICE' &&
          d.bluetooth_mac === deviceWithBleInfo.bluetooth_mac),
      );
      if (index === -1) return [deviceWithBleInfo, ...prevDevices];
      return prevDevices.map((d, idx) => (idx === index ? { ...d, ...deviceWithBleInfo } : d));
    });
  };

  const fetchDevices = async () => {
    if (!user) {
      setDevices([]);
      return;
    }

    setIsLoading(true);
    try {
      const data = await getDevicesByUser(user.id);
      setDevices(data);

      const boundDevice = data.find(
        device => device.status === DEVICE_STATUS.BOUND,
      );
      if (boundDevice) {
        setDeviceConnected(boundDevice);
      }
    } catch (error) {
      setDevices([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Periodic connection health check - verify BLE connection is still active
  useEffect(() => {
    let healthCheckInterval = null;
    let isMounted = true;

    const checkConnectionHealth = async () => {
      if (!connectedDevice || !bleConnected || !isMounted) return;

      try {
        const isStillConnected = await connectedDevice.isConnected();
        console.log('BLE_HEALTH_CHECK', isStillConnected ? 'connected' : 'disconnected');

        if (!isStillConnected && isMounted) {
          console.log('BLE_CONNECTION_LOST - Device disconnected');
          BleAnalytics.logBleDisconnect(connectedDevice, { message: 'Health check failed' }, false);

          // Update state to reflect disconnection
          setBleConnected(false);
          setConnectedDevice(null);

          // Cleanup subscriptions inline
          subscriptionsRef.current.forEach(unsub => {
            try { unsub?.(); } catch { }
          });
          subscriptionsRef.current = [];
          if (disconnectUnsubRef.current) {
            disconnectUnsubRef.current();
            disconnectUnsubRef.current = null;
          }
        }
      } catch (error) {
        console.log('BLE_HEALTH_CHECK_ERROR', error.message);
        if (isMounted) {
          // If we can't check, assume disconnected
          setBleConnected(false);
          setConnectedDevice(null);
        }
      }
    };

    if (bleConnected && connectedDevice) {
      // Check connection health every 3 seconds
      healthCheckInterval = setInterval(checkConnectionHealth, 3000);
      console.log('BLE_HEALTH_CHECK_STARTED');
    }

    return () => {
      isMounted = false;
      if (healthCheckInterval) {
        clearInterval(healthCheckInterval);
        console.log('BLE_HEALTH_CHECK_STOPPED');
      }
    };
  }, [bleConnected, connectedDevice]);

  // Start scanning for all Lumohs devices nearby (for general search)
  const startDeviceScan = async () => {
    if (!user) return;

    setConnectionError(null);
    setDiscoveredDevices([]);

    try {
      await checkPermissions();
      await waitForBluetoothOn();

      setConnectionStatus(CONNECTION_STATUS.SCANNING);

      // Scan for 10 seconds and collect all devices
      const foundDevices = await scanForDevices(
        (device, allDevices) => {
          // Real-time update as devices are found
          setDiscoveredDevices([...allDevices]);
        },
        10000 // 10 second scan
      );

      setDiscoveredDevices(foundDevices);
      setConnectionStatus(CONNECTION_STATUS.IDLE);

      return foundDevices;
    } catch (error) {
      console.log('Error scanning for devices:', error);
      setConnectionStatus(CONNECTION_STATUS.ERROR);
      setConnectionError(error?.message || 'Failed to scan for devices');

      setTimeout(() => {
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        setConnectionError(null);
      }, 3000);

      return [];
    }
  };

  // Connect to a device selected from discovered devices list
  const connectToDiscoveredDevice = async (bleDeviceInfo) => {
    if (!user || !bleDeviceInfo) return false;

    setIsCreatingDevice(true);
    setConnectionError(null);

    try {
      // Step 1: Connect to the BLE device
      setConnectionStatus(CONNECTION_STATUS.CONNECTING);

      const device = await connectToDevice(bleDeviceInfo.device);

      // Setup disconnect listener
      const unsubscribeDisconnect = listenDisconnect(device.id, error => {
        console.log('BLE_DISCONNECTED', error?.message);
        setBleConnected(false);
        setConnectedDevice(null);
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        cleanupSubscriptions();
      });
      disconnectUnsubRef.current = unsubscribeDisconnect;

      // Step 2: Read device info
      setConnectionStatus(CONNECTION_STATUS.READING_INFO);
      const deviceInfo = await readDeviceInformation(device);
      setConnectedDevice(device);
      setBleConnected(true);

      // Step 3: Build identity payload and check if device already exists for user
      setConnectionStatus(CONNECTION_STATUS.BINDING);
      const deviceData = buildDeviceDataFromBle(device, deviceInfo);

      // Check local state first, then fetch fresh list if needed
      let existingDevice = findExistingDevice(devices, device.id, deviceData);
      if (!existingDevice) {
        const freshDevices = await getDevicesByUser(user.id);
        setDevices(freshDevices);
        existingDevice = findExistingDevice(freshDevices, device.id, deviceData);
      }

      let backendDevice;
      if (existingDevice) {
        console.log('DEVICE_EXISTS - reusing existing record:', existingDevice.id);
        backendDevice = existingDevice;
      } else {
        console.log('DEVICE_NEW - creating record');
        backendDevice = await createDevice(deviceData);
      }

      const deviceWithBleInfo = {
        ...backendDevice,
        ble_device_id: device.id,
        ble_local_name: device.localName,
        ble_system_name: device.name,
      };

      upsertConnectedDevice(deviceWithBleInfo);
      setDeviceConnected(deviceWithBleInfo);
      setConnectionStatus(CONNECTION_STATUS.IDLE);
      setDiscoveredDevices([]);

      return true;
    } catch (error) {
      console.log('Error connecting to device:', error);
      setConnectionStatus(CONNECTION_STATUS.ERROR);

      const isPairingError = error?.errorCode === 200 ||
        error?.reason?.toLowerCase()?.includes('pairing') ||
        error?.message?.toLowerCase()?.includes('pairing');

      if (isPairingError) {
        setConnectionError('Pairing failed. Please go to Settings → Bluetooth, find the device, and tap "Forget This Device", then try again.');
      } else {
        setConnectionError(error?.message || 'Failed to connect');
      }

      setBleConnected(false);

      setTimeout(() => {
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        setConnectionError(null);
      }, 5000);

      return false;
    } finally {
      setIsCreatingDevice(false);
    }
  };

  // Legacy function - scan and connect to first device (kept for backward compatibility)
  const realDeviceCreate = async () => {
    if (!user) return;

    setIsCreatingDevice(true);
    setConnectionError(null);

    try {
      // Reset any stale BLE state before creating new device
      await resetBleState();

      setConnectionStatus(CONNECTION_STATUS.SCANNING);

      const { device, unsubscribeDisconnect } = await connectFlow({
        onDisconnect: error => {
          console.log('BLE_DISCONNECTED', error?.message);
          setBleConnected(false);
          setConnectedDevice(null);
          setConnectionStatus(CONNECTION_STATUS.IDLE);
          cleanupSubscriptions();
        },
      });

      setConnectionStatus(CONNECTION_STATUS.CONNECTING);
      disconnectUnsubRef.current = unsubscribeDisconnect;

      setConnectionStatus(CONNECTION_STATUS.READING_INFO);
      const deviceInfo = await readDeviceInformation(device);
      setConnectedDevice(device);
      setBleConnected(true);

      setConnectionStatus(CONNECTION_STATUS.BINDING);

      const deviceData = buildDeviceDataFromBle(device, deviceInfo);

      let existingDevice = findExistingDevice(devices, device.id, deviceData);
      if (!existingDevice) {
        const freshDevices = await getDevicesByUser(user.id);
        setDevices(freshDevices);
        existingDevice = findExistingDevice(freshDevices, device.id, deviceData);
      }

      let backendDevice;
      if (existingDevice) {
        console.log('DEVICE_EXISTS - reusing existing record:', existingDevice.id);
        backendDevice = existingDevice;
      } else {
        console.log('DEVICE_NEW - creating record');
        backendDevice = await createDevice(deviceData);
      }

      const deviceWithBleInfo = {
        ...backendDevice,
        ble_device_id: device.id,
        ble_local_name: device.localName,
        ble_system_name: device.name,
      };

      upsertConnectedDevice(deviceWithBleInfo);
      setDeviceConnected(deviceWithBleInfo);
      setConnectionStatus(CONNECTION_STATUS.IDLE);

    } catch (error) {
      console.log('Error creating device:', error);
      setConnectionStatus(CONNECTION_STATUS.ERROR);

      // Check for pairing error and give user-friendly message
      const isPairingError = error?.errorCode === 200 ||
        error?.reason?.toLowerCase()?.includes('pairing') ||
        error?.message?.toLowerCase()?.includes('pairing');

      if (isPairingError) {
        setConnectionError('Pairing failed. Please go to Settings → Bluetooth, find the device, and tap "Forget This Device", then try again.');
      } else {
        setConnectionError(error?.message || 'Failed to create device');
      }

      setBleConnected(false);

      setTimeout(() => {
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        setConnectionError(null);
      }, 5000);
    } finally {
      setIsCreatingDevice(false);
    }
  };

  // Reconnect to an already bound device via BLE
  const reconnectBle = async () => {
    if (!user || !deviceConnected) return false;

    setConnectionError(null);

    // Get the device name and stored BLE device ID for reconnection
    // Prefer ble_local_name (BLE advertising name) over nickname
    const targetDeviceName = deviceConnected.ble_local_name ||
      deviceConnected.nickname ||
      deviceConnected.device_serial?.replace('LUMOHS_', '').split('-')[0];
    const knownBleDeviceId = deviceConnected.ble_device_id || null;

    console.log('=== RECONNECT_BLE ===');
    console.log('Target device name:', targetDeviceName);
    console.log('Stored ble_local_name:', deviceConnected.ble_local_name);
    console.log('Stored ble_system_name:', deviceConnected.ble_system_name);
    console.log('Stored nickname:', deviceConnected.nickname);
    console.log('Stored BLE Device ID (UUID):', knownBleDeviceId);
    console.log('Is valid UUID?:', knownBleDeviceId?.includes('-') && knownBleDeviceId?.length > 20);
    BleAnalytics.logBleReconnectAttempt({
      targetDeviceName,
      knownBleDeviceId,
      backendDeviceId: deviceConnected?.id,
    });

    try {
      await checkPermissions();
      await waitForBluetoothOn();

      // First, reset any stale BLE state
      await resetBleState();

      setConnectionStatus(CONNECTION_STATUS.SCANNING);

      // Try to find and connect to the specific device
      // Pass the known BLE device ID for direct connection attempt (iOS workaround)
      const bleDevice = await scanForSpecificDevice(
        targetDeviceName,
        15000,
        knownBleDeviceId
      );

      setConnectionStatus(CONNECTION_STATUS.CONNECTING);

      // Setup disconnect listener
      const unsubscribeDisconnect = listenDisconnect(bleDevice.id, error => {
        console.log('BLE_DISCONNECTED', error?.message);
        setBleConnected(false);
        setConnectedDevice(null);
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        cleanupSubscriptions();
      });
      disconnectUnsubRef.current = unsubscribeDisconnect;

      setConnectionStatus(CONNECTION_STATUS.READING_INFO);
      await readDeviceInformation(bleDevice);
      setConnectedDevice(bleDevice);
      setBleConnected(true);

      // Store the BLE device ID for future reconnections
      if (bleDevice.id !== knownBleDeviceId) {
        setDeviceConnected(prev => ({
          ...prev,
          ble_device_id: bleDevice.id,
        }));
      }

      setConnectionStatus(CONNECTION_STATUS.IDLE);

      return true;
    } catch (error) {
      console.log('Error reconnecting BLE:', error);
      setConnectionStatus(CONNECTION_STATUS.ERROR);

      // Check for pairing error and give user-friendly message
      const isPairingError = error?.errorCode === 200 ||
        error?.reason?.toLowerCase()?.includes('pairing') ||
        error?.message?.toLowerCase()?.includes('pairing');

      if (isPairingError) {
        setConnectionError('Pairing failed. Please go to Settings → Bluetooth, find the device, and tap "Forget This Device", then try again.');
      } else {
        setConnectionError(error?.message || 'Failed to reconnect');
      }

      setBleConnected(false);

      setTimeout(() => {
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        setConnectionError(null);
      }, 5000); // Give more time for pairing error message

      return false;
    }
  };

  const mockDeviceCreate = async () => {
    if (!user) return;

    setIsCreatingDevice(true);
    try {
      const mockDeviceData = {
        device_serial: `LUMOHS_${Date.now()}`,
        device_model: 'PRO-GEN2',
        nickname: 'My Lumohs Device',
        bluetooth_mac: '00:00:00:00:00:00',
        connection_mode: 'BLE',
      };

      const newDevice = await createDevice(mockDeviceData);

      setDevices(prevDevices => [newDevice, ...prevDevices]);

      await connectDevice(newDevice);
    } catch (error) {
      console.log('Error creating device:', error);
    } finally {
      setIsCreatingDevice(false);
    }
  };

  const deleteDeviceById = async deviceId => {
    if (!user) return;

    try {
      // Disconnect first if this device is currently connected
      if (deviceConnected?.id === deviceId && bleConnected) {
        try {
          disconnectDeviceService(connectedDevice);
        } catch (disconnectError) {
          console.log('Error during pre-delete disconnect:', disconnectError);
        }
        setBleConnected(false);
        setConnectedDevice(null);
        cleanupSubscriptions();
      }

      await deleteDevice(deviceId);

      setDevices(prev => prev.filter(d => d.id !== deviceId));

      if (deviceConnected?.id === deviceId) {
        setDeviceConnected(null);
      }
    } catch (error) {
      console.log('Error deleting device:', error);
    }
  };

  // Connect to an existing/known device (searches for specific device name)
  const connectDevice = async device => {
    if (!user || !device) return false;

    setConnectionError(null);

    // Get the device name to search for
    // Prefer ble_local_name (BLE advertising name) over nickname
    const targetDeviceName = device.ble_local_name ||
      device.nickname ||
      device.device_serial?.replace('LUMOHS_', '').split('-')[0];
    // Get stored BLE device ID for direct connection attempt (iOS workaround)
    const knownBleDeviceId = device.ble_device_id || null;

    if (!targetDeviceName) {
      setConnectionError('Device name not found');
      return false;
    }

    console.log('=== CONNECT_DEVICE ===');
    console.log('Target device name:', targetDeviceName);
    console.log('Stored ble_local_name:', device.ble_local_name);
    console.log('Stored ble_system_name:', device.ble_system_name);
    console.log('Stored nickname:', device.nickname);
    console.log('Stored BLE Device ID (UUID):', knownBleDeviceId);

    BleAnalytics.logBleReconnectAttempt({
      targetDeviceName,
      knownBleDeviceId,
      backendDeviceId: device?.id,
    });

    try {
      await checkPermissions();
      await waitForBluetoothOn();

      // Reset any stale BLE state before connecting
      await resetBleState();

      // Step 1: Scanning for specific device
      setConnectionStatus(CONNECTION_STATUS.SCANNING);
      console.log('Looking for device:', targetDeviceName);

      // Pass known BLE device ID for direct connection attempt
      const bleDevice = await scanForSpecificDevice(
        targetDeviceName,
        15000,
        knownBleDeviceId
      );

      // Step 2: Setup disconnect listener
      setConnectionStatus(CONNECTION_STATUS.CONNECTING);
      const unsubscribeDisconnect = listenDisconnect(bleDevice.id, error => {
        console.log('BLE_DISCONNECTED', error?.message);
        setBleConnected(false);
        setConnectedDevice(null);
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        cleanupSubscriptions();
      });
      disconnectUnsubRef.current = unsubscribeDisconnect;

      // Step 3: Reading device info
      setConnectionStatus(CONNECTION_STATUS.READING_INFO);
      await readDeviceInformation(bleDevice);
      setConnectedDevice(bleDevice);
      setBleConnected(true);

      // Store the BLE device ID and names for future reconnections (no API call needed)
      console.log('=== STORING BLE INFO (connectDevice) ===');
      console.log('BLE Device ID:', bleDevice.id);
      console.log('BLE localName:', bleDevice.localName);
      console.log('BLE name:', bleDevice.name);

      const deviceWithBleInfo = {
        ...device,
        ble_device_id: bleDevice.id,
        ble_local_name: bleDevice.localName,
        ble_system_name: bleDevice.name,
      };

      setDevices(prevDevices =>
        prevDevices.map(d =>
          d.id === device.id ? {
            ...d,
            ble_device_id: bleDevice.id,
            ble_local_name: bleDevice.localName,
            ble_system_name: bleDevice.name,
          } : d,
        ),
      );
      setDeviceConnected(deviceWithBleInfo);
      setConnectionStatus(CONNECTION_STATUS.IDLE);
      return true;
    } catch (error) {
      console.log('Error connecting device:', error);
      setConnectionStatus(CONNECTION_STATUS.ERROR);

      // Check for pairing error and give user-friendly message
      const isPairingError = error?.errorCode === 200 ||
        error?.reason?.toLowerCase()?.includes('pairing') ||
        error?.message?.toLowerCase()?.includes('pairing');

      if (isPairingError) {
        setConnectionError('Pairing failed. Please go to Settings → Bluetooth, find the device, and tap "Forget This Device", then try again.');
      } else {
        setConnectionError(error?.message || 'Failed to connect');
      }

      setBleConnected(false);
      setConnectedDevice(null);

      // Reset error state after a delay (longer for pairing error to read message)
      setTimeout(() => {
        setConnectionStatus(CONNECTION_STATUS.IDLE);
        setConnectionError(null);
      }, isPairingError ? 8000 : 3000);

      return false;
    }
  };

  const disconnectDevice = async device => {
    if (!user || !device) return false;

    try {
      setConnectionStatus(CONNECTION_STATUS.DISCONNECTING);

      // Disconnect BLE (no API call needed for connection status)
      disconnectDeviceService(connectedDevice);

      setDeviceConnected(null);
      setBleConnected(false);
      setConnectedDevice(null);
      setConnectionStatus(CONNECTION_STATUS.IDLE);
      cleanupSubscriptions();
      return true;
    } catch (error) {
      console.log('Error disconnecting device:', error);
      setConnectionStatus(CONNECTION_STATUS.IDLE);
      return false;
    }
  };

  // Disconnect BLE only (keep device bound)
  const disconnectBle = async () => {
    try {
      disconnectDeviceService(connectedDevice);
      setBleConnected(false);
      setConnectedDevice(null);
      cleanupSubscriptions();
      return true;
    } catch (error) {
      console.log('Error disconnecting BLE:', error);
      return false;
    }
  };

  // Cancel ongoing connection process
  const cancelConnection = () => {
    console.log('CONNECTION_CANCELLED');
    BleAnalytics.logBleFlowCancelled('user_initiated', connectionStatus);
    stopScan();
    setConnectionStatus(CONNECTION_STATUS.IDLE);
    setConnectionError(null);
    setIsCreatingDevice(false);
  };

  const cleanupSubscriptions = () => {
    subscriptionsRef.current.forEach(unsub => {
      try {
        unsub?.();
      } catch { }
    });

    subscriptionsRef.current = [];

    if (disconnectUnsubRef.current) {
      disconnectUnsubRef.current();
      disconnectUnsubRef.current = null;
    }
  };

  const startTreatment = async treatmentData => {
    setIsCreatingTreatment(true);
    setIsCancellingSession(false); // Reset cancelling state when starting treatment
    try {
      const treatment = await createTreatment(treatmentData);
      setCurrentTreatment(treatment);
      return treatment;
    } catch (error) {
      console.log('Error starting treatment:', error);
      throw error;
    } finally {
      setIsCreatingTreatment(false);
    }
  };

  const updateTreatment = async (treatmentId, treatmentData) => {
    setIsCreatingTreatment(true);
    try {
      const treatment = await updatePreTreatment(treatmentId, treatmentData);
      setCurrentTreatment(prev => ({ ...prev, ...treatment }));
      return treatment;
    } catch (error) {
      Alert.alert('Error', 'Failed to update treatment. Please try again.');
      console.log('Error updating treatment:', error);
      throw error;
    } finally {
      setIsCreatingTreatment(false);
    }
  };

  const uploadPhoto = async (treatmentId, photoUri) => {
    setIsUploadingPhoto(true);
    try {
      const photoFile = {
        uri: photoUri,
        type: 'image/jpeg',
        name: `photo_${Date.now()}.jpg`,
      };
      const res = await uploadTreatmentPhoto(treatmentId, photoFile);
      return res;
    } catch (error) {
      console.log('Error uploading photo:', error);
      throw error;
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const analyzePostPhoto = async (treatmentId, photoUri) => {
    setIsAnalyzingPostPhoto(true);
    try {
      const photoFile = {
        uri: photoUri,
        type: 'image/jpeg',
        name: `photo_${Date.now()}.jpg`,
      };
      await postAnalyzeTreatment(treatmentId, photoFile);
    } catch (error) {
      console.log('Error analyzing post photo:', error);
      throw error;
    } finally {
      setIsAnalyzingPostPhoto(false);
    }
  };

  const clearTreatment = () => {
    setCurrentTreatment(null);
    setIsCancellingSession(false);
  };

  const finishTreatment = async (treatmentId, treatmentData) => {
    if (!treatmentId) {
      console.log('No treatment ID provided for completion');
      return null;
    }

    try {
      const response = await completeTreatment(treatmentId, treatmentData);
      setCurrentTreatment(null);
      return response;
    } catch (error) {
      console.log('Error completing treatment:', error);
      throw error;
    }
  };

  const cancelSession = async treatmentId => {
    if (!treatmentId) {
      return false;
    }

    setIsCancellingSession(true);

    try {
      await cancelTreatment(treatmentId);
      setCurrentTreatment(null);
      return true;
    } catch (error) {
      setIsCancellingSession(false); // Reset on error
      return false;
    }
  };

  const fetchLeaderboard = async () => {
    if (!user) {
      setLeaderboardData({
        [LEADERBOARD_METRICS.CORNEOCYTES_REMOVED]: {
          [LEADERBOARD_PERIODS.THIS_MONTH]: [],
          [LEADERBOARD_PERIODS.ALL_TIME]: [],
        },
        [LEADERBOARD_METRICS.MOST_IMPROVEMENT]: {
          [LEADERBOARD_PERIODS.THIS_MONTH]: [],
          [LEADERBOARD_PERIODS.ALL_TIME]: [],
        },
      });
      setTreatmentStats(null);
      return;
    }

    setIsLoadingLeaderboard(true);
    try {
      const thisMonthParams = getLeaderboardDateRange(
        LEADERBOARD_PERIODS.THIS_MONTH,
      );
      const allTimeParams = getLeaderboardDateRange(
        LEADERBOARD_PERIODS.ALL_TIME,
      );

      const [
        improvementThisMonth,
        improvementAllTime,
        corneocytesThisMonth,
        corneocytesAllTime,
        stats,
      ] = await Promise.all([
        getImprovementLeaderboard(thisMonthParams),
        getImprovementLeaderboard(allTimeParams),
        getCorneocytesLeaderboard(thisMonthParams),
        getCorneocytesLeaderboard(allTimeParams),
        getTreatmentStats(),
      ]);

      setLeaderboardData({
        [LEADERBOARD_METRICS.MOST_IMPROVEMENT]: {
          [LEADERBOARD_PERIODS.THIS_MONTH]: improvementThisMonth,
          [LEADERBOARD_PERIODS.ALL_TIME]: improvementAllTime,
        },
        [LEADERBOARD_METRICS.CORNEOCYTES_REMOVED]: {
          [LEADERBOARD_PERIODS.THIS_MONTH]: corneocytesThisMonth,
          [LEADERBOARD_PERIODS.ALL_TIME]: corneocytesAllTime,
        },
      });
      setTreatmentStats(stats);
    } catch (error) {
      console.error('Leaderboard fetch error:', error);
    } finally {
      setIsLoadingLeaderboard(false);
    }
  };

  const sendTelemetry = useCallback(
    async (treatmentId, batteryLevel, deviceColor, lightOn, lightColor) => {
      if (!treatmentId) {
        return null;
      }

      if (isCancellingSession) {
        console.log('Session is being cancelled, skipping telemetry');
        return null;
      }

      try {
        const telemetryData = {
          timestamp: new Date().toISOString(),
          battery_level: Math.round(batteryLevel),
          device_color: deviceColor,
          light_on: lightOn,
          light_color: lightColor,
        };

        const response = await saveTelemetry(treatmentId, telemetryData);
        return response;
      } catch (error) {
        console.log('Error sending telemetry:', error);
        return null;
      }
    },
    [isCancellingSession],
  );

  useEffect(() => {
    if (!user) return;
    fetchDevices();
    fetchLeaderboard();
  }, [user]);

  return (
    <DeviceContext.Provider
      value={{
        devices,
        deviceConnected,
        setDeviceConnected,
        connectDevice,
        connectedDevice,
        bleTester,
        enableBleTester,
        disableBleTester,
        bleConnected,
        connectionStatus,
        connectionError,
        CONNECTION_STATUS,
        cancelConnection,
        discoveredDevices,
        startDeviceScan,
        connectToDiscoveredDevice,
        reconnectBle,
        disconnectBle,
        disconnectDevice,
        isLoading,
        isCreatingDevice,
        mockDeviceCreate,
        realDeviceCreate,
        deleteDeviceById,
        currentTreatment,
        isCreatingTreatment,
        isUploadingPhoto,
        isAnalyzingPostPhoto,
        isCancellingSession,
        startTreatment,
        updateTreatment,
        uploadPhoto,
        analyzePostPhoto,
        clearTreatment,
        cancelSession,
        finishTreatment,
        sendTelemetry,
        leaderboardData,
        isLoadingLeaderboard,
        fetchLeaderboard,
        treatmentStats,
      }}>
      {children}
    </DeviceContext.Provider>
  );
}
