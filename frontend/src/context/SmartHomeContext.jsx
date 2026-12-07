import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth } from './AuthContext';
import {
  getAppliances as fetchAppliancesApi,
  createAppliance as createApplianceApi,
  updateAppliance as updateApplianceApi,
  deleteAppliance as deleteApplianceApi,
  controlAppliance as controlApplianceApi,
  getDevices as fetchDevicesApi,
  getClimateGuard as fetchClimateGuardApi,
  updateClimateGuard as updateClimateGuardApi,
  getRoomClimateLatest as fetchRoomClimateLatestApi
} from '../services/api';
import { initSocket, disconnectSocket } from '../services/socket';

const SmartHomeContext = createContext();

export const SmartHomeProvider = ({ children }) => {
  const { token, isAuthenticated } = useAuth();
  const [appliances, setAppliances] = useState([]);
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mqttConnected, setMqttConnected] = useState(true);
  const [localBridgeConnected, setLocalBridgeConnected] = useState(false);
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const [activeEspUrl, setActiveEspUrl] = useState(isHttps ? '/api' : 'http://192.168.4.1');

  // Room Environmental DHT22 State (starts as null until live hardware reading arrives)
  const [roomClimate, setRoomClimate] = useState(null);

  // Automated Climate Guard (DHT22 -> AC Control) State
  const [climateGuard, setClimateGuard] = useState({
    isEnabled: true,
    highThreshold: 26.0,
    lowThreshold: 21.0,
    highAction: 'turn_on_ac',
    lowAction: 'turn_off_ac',
    targetCoolTemp: 22,
    targetWarmTemp: 25,
    lastAction: {
      type: 'none',
      description: 'Actively monitoring DHT22 sensor readings.'
    }
  });

  // Filters & Search
  const [activeRoom, setActiveRoom] = useState('All');
  const [activeType, setActiveType] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Drawers state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingAppliance, setEditingAppliance] = useState(null);
  const [activeRemoteAppliance, setActiveRemoteAppliance] = useState(null); // For Virtual Remote (AC/TV)
  const [learningModalData, setLearningModalData] = useState(null); // { applianceId, buttonName, buttonType }

  // Pending commands tracker: { [applianceId]: true }
  const [pendingCommands, setPendingCommands] = useState({});

  // Toast notifications
  const [notifications, setNotifications] = useState([]);

  const addNotification = useCallback((notif) => {
    const notifId = notif.id || (typeof window !== 'undefined' && window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${(performance.now() * 1000).toString(16)}`);
    const newNotif = {
      ...notif,
      id: notifId,
      timestamp: notif.timestamp || new Date().toISOString()
    };
    setNotifications((prev) => [newNotif, ...prev.slice(0, 5)]);

    // Auto dismiss after 2 seconds
    const duration = notif.duration || 2000;
    setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    }, duration);
  }, []);

  const removeNotification = useCallback((id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  // Fetch initial data
  const loadData = useCallback(async () => {
    const activeToken = token || localStorage.getItem('smarthome_token');
    if (!activeToken) {
      setLoading(false);
      return;
    }

    try {
      const [appRes, devRes, climateRes, latestClimateRes] = await Promise.all([
        fetchAppliancesApi().catch((err) => {
          console.warn('[SmartHomeContext] Appliances fetch notice:', err.message);
          return { data: { data: [] } };
        }),
        fetchDevicesApi().catch((err) => {
          console.warn('[SmartHomeContext] Devices fetch notice:', err.message);
          return { data: { data: [] } };
        }),
        fetchClimateGuardApi().catch(() => null),
        fetchRoomClimateLatestApi().catch(() => null)
      ]);

      if (appRes.data?.data && Array.isArray(appRes.data.data) && appRes.data.data.length > 0) {
        setAppliances(appRes.data.data);
      }
      if (devRes.data?.data && Array.isArray(devRes.data.data)) {
        setDevices(devRes.data.data);
        if (devRes.data.mqttConnected !== undefined) setMqttConnected(devRes.data.mqttConnected);
        if (devRes.data.localBridgeConnected !== undefined) setLocalBridgeConnected(devRes.data.localBridgeConnected);
        if (devRes.data.activeEspUrl) setActiveEspUrl(isHttps ? '/api' : devRes.data.activeEspUrl);
      }
      if (latestClimateRes?.data?.data) {
        setRoomClimate(latestClimateRes.data.data);
      } else if (climateRes?.data?.data?.climate) {
        setRoomClimate(climateRes.data.data.climate);
      }
      if (climateRes?.data?.data?.config) {
        setClimateGuard((prev) => ({
          ...prev,
          ...climateRes.data.data.config,
          lastAction: climateRes.data.data.lastAction || prev.lastAction
        }));
      }
    } catch (err) {
      console.error('[SmartHomeContext] Load error:', err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  // Auto-retry load only when authenticated and appliances list is empty
  useEffect(() => {
    const hasAuth = Boolean(token || isAuthenticated || localStorage.getItem('smarthome_token'));
    if (hasAuth && appliances.length === 0) {
      const retryTimer = setTimeout(() => {
        loadData();
      }, 3000);
      return () => clearTimeout(retryTimer);
    }
  }, [appliances.length, loadData, token, isAuthenticated]);

  useEffect(() => {
    const hasAuth = Boolean(token || isAuthenticated || localStorage.getItem('smarthome_token'));
    if (!hasAuth) {
      disconnectSocket();
      setLoading(false);
      return undefined;
    }

    loadData();

    // Setup Socket.IO listeners
    const socket = initSocket();

    const handleConnect = () => {
      console.log('[Socket] Connected to backend! Refreshing appliances...');
      loadData();
    };

    socket.on('connect', handleConnect);

    socket.on('appliance:update', (updatedAppliance) => {
      setAppliances((prev) => {
        const index = prev.findIndex((a) => a.id === updatedAppliance.id);
        if (index !== -1) {
          const updated = [...prev];
          updated[index] = updatedAppliance;
          return updated;
        }
        return [updatedAppliance, ...prev];
      });

      // Clear pending state for this appliance
      setPendingCommands((prev) => {
        const next = { ...prev };
        delete next[updatedAppliance.id];
        return next;
      });
    });

    socket.on('device:status', (updatedDevice) => {
      setDevices((prev) =>
        prev.map((d) => (d.id === updatedDevice.id ? { ...d, ...updatedDevice } : d))
      );
    });

    socket.on('notification:new', (notif) => {
      addNotification(notif);
    });

    // Real-time DHT22 Environmental Telemetry
    socket.on('room:climate', (climate) => {
      setRoomClimate(climate);
    });

    socket.on('sensor:reading', (reading) => {
      if (
        reading.sensorType === 'room_temperature' ||
        reading.applianceId === 'ac-001' ||
        reading.applianceId === 'room-001'
      ) {
        setRoomClimate((prev) => ({
          ...(prev || {}),
          temperature: reading.temperature !== undefined ? reading.temperature : reading.readingValue,
          humidity: reading.humidity !== undefined ? reading.humidity : (prev?.humidity ?? null),
          lastUpdated: reading.timestamp
        }));
      }
    });

    socket.on('climate:guard:config', (newConfig) => {
      setClimateGuard((prev) => ({ ...prev, ...newConfig }));
    });

    socket.on('climate:guard:trigger', (event) => {
      if (event.lastAction) {
        setClimateGuard((prev) => ({ ...prev, lastAction: event.lastAction }));
      }
    });

    return () => {
      socket.off('connect', handleConnect);
      socket.off('appliance:update');
      socket.off('device:status');
      socket.off('notification:new');
      socket.off('room:climate');
      socket.off('sensor:reading');
      socket.off('climate:guard:config');
      socket.off('climate:guard:trigger');
    };
  }, [token, isAuthenticated, loadData, addNotification]);

  // Dispatch control command with optimistic desiredState and confirmed reportedState
  const control = async (id, payload, options = {}) => {
    setPendingCommands((prev) => ({ ...prev, [id]: true }));

    const previousAppliance = appliances.find((a) => a.id === id);

    // Optimistic update ONLY on desiredState for UI responsiveness
    setAppliances((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              desiredState: { ...a.desiredState, ...payload }
            }
          : a
      )
    );

    try {
      const res = await controlApplianceApi(id, payload, { wait: options.wait ?? true });
      if (res.data?.data) {
        setAppliances((prev) =>
          prev.map((a) => (a.id === id ? res.data.data : a))
        );
      } else if (res.data?.success) {
        setAppliances((prev) =>
          prev.map((a) =>
            a.id === id
              ? {
                  ...a,
                  reportedState: {
                    ...a.reportedState,
                    ...payload,
                    lastUpdated: new Date().toISOString()
                  }
                }
              : a
          )
        );
      }
      return { success: true, via: res.data?.via };
    } catch (err) {
      console.error('[SmartHomeContext] Control error:', err);
      // Revert desired state if hardware communication failed
      if (previousAppliance) {
        setAppliances((prev) =>
          prev.map((a) => (a.id === id ? previousAppliance : a))
        );
      }
      addNotification({
        type: 'error',
        title: 'Command Failed',
        message: err.response?.data?.message || 'Could not communicate with hardware appliance'
      });
      return { success: false, error: err.response?.data?.message || err.message };
    } finally {
      setPendingCommands((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const addAppliance = async (applianceData) => {
    try {
      const res = await createApplianceApi(applianceData);
      if (res.data?.success) {
        addNotification({
          type: 'success',
          title: 'Appliance Configured',
          message: `${res.data.data.name} has been added to ${res.data.data.room}.`
        });
        setIsAddModalOpen(false);
        return { success: true, data: res.data.data };
      }
      return { success: false, message: res.data?.message };
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Creation Failed',
        message: err.response?.data?.message || 'Failed to add appliance'
      });
      return { success: false };
    }
  };

  const updateAppliance = async (id, applianceData) => {
    try {
      const res = await updateApplianceApi(id, applianceData);
      if (res.data?.success) {
        addNotification({
          type: 'success',
          title: 'Settings Saved',
          message: `Configuration for ${res.data.data.name} updated.`
        });
        setEditingAppliance(null);
        return { success: true };
      }
      return { success: false };
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Update Failed',
        message: err.response?.data?.message || 'Failed to update appliance'
      });
      return { success: false };
    }
  };

  const deleteAppliance = async (id) => {
    try {
      const res = await deleteApplianceApi(id);
      if (res.data?.success) {
        setAppliances((prev) => prev.filter((a) => a.id !== id));
        addNotification({
          type: 'info',
          title: 'Appliance Removed',
          message: 'Device disconnected and removed from dashboard.'
        });
        return { success: true };
      }
      return { success: false };
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Removal Failed',
        message: err.response?.data?.message || 'Failed to delete appliance'
      });
      return { success: false };
    }
  };

  const updateClimateGuardConfig = async (newConfig) => {
    setClimateGuard((prev) => ({ ...prev, ...newConfig }));
    try {
      await updateClimateGuardApi(newConfig);
      addNotification({
        type: 'success',
        title: 'Climate Guard Updated',
        message: 'Temperature regulation thresholds saved.'
      });
    } catch (err) {
      console.error('Failed to update Climate Guard config:', err);
    }
  };

  // Rooms list derived from appliances
  const rooms = ['All', ...new Set(appliances.map((a) => a.room).filter(Boolean))];

  return (
    <SmartHomeContext.Provider
      value={{
        appliances,
        devices,
        loading,
        mqttConnected,
        localBridgeConnected,
        activeEspUrl,
        rooms,
        activeRoom,
        setActiveRoom,
        activeType,
        setActiveType,
        searchQuery,
        setSearchQuery,
        pendingCommands,
        control,
        addAppliance,
        updateAppliance,
        deleteAppliance,
        isAddModalOpen,
        setIsAddModalOpen,
        editingAppliance,
        setEditingAppliance,
        activeRemoteAppliance,
        setActiveRemoteAppliance,
        learningModalData,
        setLearningModalData,
        notifications,
        addNotification,
        removeNotification,
        roomClimate,
        climateGuard,
        updateClimateGuardConfig,
        refreshData: loadData
      }}
    >
      {children}
    </SmartHomeContext.Provider>
  );
};

export const useSmartHome = () => useContext(SmartHomeContext);
