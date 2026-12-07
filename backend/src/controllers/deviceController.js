import { DeviceRepo } from '../models/repo.js';
import { isMqttConnected } from '../services/mqttService.js';
import { getActiveEspUrl } from '../services/esp32LocalBridge.js';
import { isEspOnline, getEspPresence } from '../services/devicePresence.js';
import { isValidId } from '../utils/validation.js';

const isDev = () => process.env.NODE_ENV !== 'production';

export const getDevices = async (req, res) => {
  try {
    const devices = await DeviceRepo.find();
    const mqttConnected = isMqttConnected();
    const espHardwareOnline = isEspOnline();
    const espPresence = getEspPresence();

    const enriched = devices.map((d) => {
      let connected = false;
      let via = 'none';
      let lastSeen = d.lastSeen || new Date().toISOString();
      let ageSeconds = 999999;

      const devPresence = getEspPresence(d.id);
      const isDevOnline = isEspOnline(d.id);

      // Accurately reflect real presence per ESP32 node
      connected = isDevOnline;
      via = devPresence.via;
      lastSeen = devPresence.lastSeen || d.lastSeen;
      ageSeconds = devPresence.ageSeconds;

      return {
        ...d,
        connectionStatus: connected ? 'online' : 'offline',
        status: {
          connected,
          via,
          lastSeen,
          ageSeconds
        }
      };
    });

    return res.json({
      success: true,
      count: enriched.length,
      mqttConnected,
      espOnline: espHardwareOnline,
      localBridgeConnected: espPresence.via === 'http' || espPresence.via === 'both',
      activeEspUrl: getActiveEspUrl(),
      data: enriched
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve devices' });
  }
};

export const registerDevice = async (req, res) => {
  try {
    const { name, espIdentifier, assignedRoom, capabilities } = req.body;
    if (!name || !espIdentifier) {
      return res.status(400).json({ success: false, message: 'Device name and ESP identifier are required.' });
    }

    if (!isValidId(espIdentifier)) {
      return res.status(400).json({ success: false, message: 'Invalid espIdentifier format.' });
    }

    const newDevice = {
      id: `esp32-${Date.now().toString(36)}`,
      name,
      espIdentifier,
      mqttClientId: `client-${espIdentifier.toLowerCase()}`,
      ipAddress: '192.168.4.1',
      connectionStatus: 'online',
      firmwareVersion: 'v3.2.0-offline',
      lastSeen: new Date().toISOString(),
      assignedRoom: assignedRoom || 'Living Room',
      capabilities: capabilities || ['PWM_LIGHT', 'RELAY_CONTROL']
    };

    const saved = await DeviceRepo.create(newDevice);
    return res.status(201).json({ success: true, message: 'ESP32 device registered', data: saved });
  } catch (err) {
    console.error('[Device] registerDevice error:', err);
    return res.status(500).json({ success: false, message: 'Registration failed', ...(isDev() && { error: err.message }) });
  }
};

export const getDeviceStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid device ID format.' });
    }

    const device = await DeviceRepo.findById(id);
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found' });
    }

    const isGateway = device.id === 'esp32-node-01';
    const espHardwareOnline = isEspOnline();
    const espPresence = getEspPresence();

    let connected = false;
    let via = 'none';
    let lastSeen = device.lastSeen || new Date().toISOString();
    let ageSeconds = 999999;

    if (isGateway) {
      connected = espHardwareOnline;
      via = espPresence.via;
      lastSeen = espPresence.lastSeen || device.lastSeen;
      ageSeconds = espPresence.ageSeconds;
    } else {
      connected = (device.connectionStatus === 'online');
      via = device.connectionStatus === 'online' ? 'mqtt' : 'none';
      if (lastSeen) {
        ageSeconds = Math.max(0, Math.floor((Date.now() - new Date(lastSeen).getTime()) / 1000));
      }
    }

    return res.json({
      success: true,
      data: {
        ...device,
        connectionStatus: connected ? 'online' : 'offline',
        status: {
          connected,
          via,
          lastSeen,
          ageSeconds
        }
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve device status' });
  }
};
