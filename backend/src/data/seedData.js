import 'dotenv/config';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const initialEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@smarthome.io').trim().toLowerCase();
const initialPassword = process.env.INITIAL_ADMIN_PASSWORD;

let effectivePassword = initialPassword;
if (!effectivePassword) {
  effectivePassword = crypto.randomBytes(6).toString('hex');
  console.log('================================================================');
  console.log('🔑 INITIAL ADMIN ACCOUNT GENERATED (no INITIAL_ADMIN_PASSWORD set)');
  console.log(`Email:    ${initialEmail}`);
  console.log(`Password: ${effectivePassword}`);
  console.log('Please change or configure INITIAL_ADMIN_PASSWORD in your .env');
  console.log('================================================================');
}

const salt = bcrypt.genSaltSync(10);
const passwordHash = bcrypt.hashSync(effectivePassword, salt);

export const defaultUser = {
  id: 'user-001',
  name: 'Pushparaj Chaudhary',
  email: initialEmail,
  passwordHash,
  homeName: 'Nova Smart Residence',
  role: 'admin',
  createdAt: new Date().toISOString()
};

export const defaultDevices = [
  {
    id: 'esp32-node-01',
    name: 'ESP32 Node 1 - Bedroom Suite',
    espIdentifier: 'ESP32_BEDROOM_01',
    mqttClientId: 'esp32-client-bedroom-01',
    ipAddress: '192.168.1.120',
    connectionStatus: 'online',
    firmwareVersion: 'v3.2.0-offline',
    lastSeen: new Date().toISOString(),
    assignedRoom: 'Bedroom',
    capabilities: [
      'PWM_LIGHT',
      'PWM_FAN',
      'TB6612_DUAL_MOTOR',
      'IR_RX_TX',
      'DHT22',
      'OLED_SSD1306',
      'IR_PHOTODIODE_ADC'
    ]
  },
  {
    id: 'esp32-node-02',
    name: 'ESP32 Node 2 - Hall & Kitchen',
    espIdentifier: 'ESP32_HALL_02',
    mqttClientId: 'esp32-client-hall-02',
    ipAddress: '192.168.1.125',
    connectionStatus: 'online',
    firmwareVersion: 'v3.2.0-offline',
    lastSeen: new Date().toISOString(),
    assignedRoom: 'Hall',
    capabilities: [
      'RELAY_LIGHT',
      'FRIDGE_LED',
      'WASHER_LED',
      'TB6612_WASHER_MOTOR'
    ]
  }
];

export const defaultAppliances = [
  {
    id: 'light-001',
    userId: 'user-001',
    name: 'Hall Normal Light',
    type: 'light',
    room: 'Hall',
    deviceId: 'esp32-node-02',
    features: {
      dimmable: true,
      rgbSupport: false,
      colorTempSupport: true
    },
    hardware: {
      nodeId: 'esp32-node-02',
      nodeName: 'ESP32 #2 (Hall & Kitchen)',
      outputPin: 'GPIO 32',
      outputType: 'PWM / Relay LED',
      buttonPin: 'GPIO 21',
      buttonType: 'Tactile Button (Active LOW)'
    },
    reportedState: {
      power: false,
      brightness: 85,
      colorTemp: 4000,
      color: '#4f46e5',
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      brightness: 85,
      colorTemp: 4000,
      color: '#4f46e5'
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-02/light/light-001/command',
      stateTopic: 'smarthome/esp32-node-02/light/light-001/state'
    },
    energyRating: 25 // Watts
  },
  {
    id: 'light-002',
    userId: 'user-001',
    name: 'Bedside Night Lamp',
    type: 'light',
    room: 'Bedroom',
    deviceId: 'esp32-node-01',
    features: {
      dimmable: true,
      rgbSupport: true,
      colorTempSupport: true
    },
    hardware: {
      nodeId: 'esp32-node-01',
      nodeName: 'ESP32 #1 (Bedroom)',
      outputPin: 'GPIO 33',
      outputType: 'PWM LED (Night Warm Lamp)',
      buttonPin: 'GPIO 16',
      buttonType: 'Tactile Button (Active LOW, INPUT_PULLUP)'
    },
    reportedState: {
      power: false,
      brightness: 20,
      colorTemp: 2700,
      color: '#f59e0b',
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      brightness: 20,
      colorTemp: 2700,
      color: '#f59e0b'
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-01/light/light-002/command',
      stateTopic: 'smarthome/esp32-node-01/light/light-002/state'
    },
    energyRating: 12 // Watts
  },
  {
    id: 'light-003',
    userId: 'user-001',
    name: 'Bedroom Normal Light',
    type: 'light',
    room: 'Bedroom',
    deviceId: 'esp32-node-01',
    features: {
      dimmable: true,
      rgbSupport: false,
      colorTempSupport: true
    },
    hardware: {
      nodeId: 'esp32-node-01',
      nodeName: 'ESP32 #1 (Bedroom)',
      outputPin: 'GPIO 32',
      outputType: 'PWM LED / Relay',
      buttonPin: 'GPIO 4',
      buttonType: 'Tactile Button (Active LOW, INPUT_PULLUP)'
    },
    reportedState: {
      power: false,
      brightness: 80,
      colorTemp: 4000,
      color: '#3b82f6',
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      brightness: 80,
      colorTemp: 4000,
      color: '#3b82f6'
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-01/light/light-003/command',
      stateTopic: 'smarthome/esp32-node-01/light/light-003/state'
    },
    energyRating: 30 // Watts
  },
  {
    id: 'fan-001',
    userId: 'user-001',
    name: 'Master Ceiling Fan',
    type: 'fan',
    room: 'Bedroom',
    deviceId: 'esp32-node-01',
    features: {
      speedLevels: 5,
      reversible: false,
      presets: ['Low', 'Medium', 'High']
    },
    hardware: {
      nodeId: 'esp32-node-01',
      nodeName: 'ESP32 #1 (Bedroom)',
      outputPin: 'TB6612 Motor A: GPIO 23 (PWMA), 13 (AIN1), GND (AIN2)',
      outputType: 'TB6612FNG H-Bridge Motor Driver',
      buttonPin: 'GPIO 18',
      buttonType: 'Tactile Button (Active LOW, INPUT_PULLUP)'
    },
    reportedState: {
      power: false,
      speed: 65,
      preset: 'Medium',
      direction: 'forward',
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      speed: 65,
      preset: 'Medium'
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-01/fan/fan-001/command',
      stateTopic: 'smarthome/esp32-node-01/fan/fan-001/state'
    },
    energyRating: 60 // Watts
  },
  {
    id: 'ac-001',
    userId: 'user-001',
    name: 'Inverter Climate AC',
    type: 'ac',
    room: 'Bedroom',
    deviceId: 'esp32-node-01',
    features: {
      irControl: true,
      modes: ['cool', 'heat', 'fan', 'auto', 'dry'],
      fanSpeeds: ['auto', 'low', 'mid', 'high', 'turbo'],
      swingSupport: true,
      minTemp: 16,
      maxTemp: 30
    },
    hardware: {
      nodeId: 'esp32-node-01',
      nodeName: 'ESP32 #1 (Bedroom)',
      outputPin: 'GPIO 25 (AC LED) + GPIO 19 (Dedicated AC IR TX Blaster)',
      outputType: 'Status LED + Dedicated 940nm AC IR Blaster (Aimed at Real Room AC)',
      buttonPin: 'GPIO 17',
      buttonType: 'Tactile Button (Active LOW, INPUT_PULLUP)'
    },
    reportedState: {
      power: false,
      temperature: 22,
      targetTemperature: 22,
      mode: 'cool',
      fanSpeed: 'mid',
      swing: true,
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      temperature: 22,
      mode: 'cool',
      fanSpeed: 'mid',
      swing: true
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-01/ac/ac-001/command',
      stateTopic: 'smarthome/esp32-node-01/ac/ac-001/state'
    },
    energyRating: 1200 // Watts
  },
  {
    id: 'tv-001',
    userId: 'user-001',
    name: 'OLED Cinema Smart TV',
    type: 'tv',
    room: 'Bedroom',
    deviceId: 'esp32-node-01',
    features: {
      irControl: true,
      volumeLevels: 100,
      sourceList: ['HDMI 1', 'HDMI 2', 'Netflix', 'YouTube']
    },
    hardware: {
      nodeId: 'esp32-node-01',
      nodeName: 'ESP32 #1 (Bedroom)',
      outputPin: 'GPIO 26 (TV LED) + GPIO 15 (Dedicated TV IR TX Blaster) + GPIO 14 (IR Receiver) + GPIO 21/22 (OLED)',
      outputType: '0.96" SSD1306 OLED (Virtual TV Screen) + 940nm TV IR Blaster + IR Receiver Loopback',
      buttonPin: 'GPIO 5',
      buttonType: 'Tactile Button (Active LOW, INPUT_PULLUP)'
    },
    reportedState: {
      power: false,
      volume: 25,
      isMuted: false,
      channel: 1,
      source: 'HDMI 1',
      lastCommand: 'Standby',
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      volume: 25,
      isMuted: false,
      source: 'HDMI 1'
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-01/tv/tv-001/command',
      stateTopic: 'smarthome/esp32-node-01/tv/tv-001/state'
    },
    energyRating: 110 // Watts
  },
  {
    id: 'fridge-001',
    userId: 'user-001',
    name: 'Family Hub Refrigerator',
    type: 'refrigerator',
    room: 'Kitchen',
    deviceId: 'esp32-node-02',
    features: {
      tempMonitoring: true,
      dualZone: true,
      doorSensor: true,
      ecoMode: true
    },
    hardware: {
      nodeId: 'esp32-node-02',
      nodeName: 'ESP32 #2 (Hall & Kitchen)',
      outputPin: 'GPIO 33',
      outputType: 'Status Indicator LED',
      buttonPin: 'GPIO 22',
      buttonType: 'Tactile Button (Active LOW, INPUT_PULLUP)'
    },
    reportedState: {
      power: false,
      fridgeTemp: 3.5,
      freezerTemp: -18.0,
      targetFridgeTemp: 4.0,
      targetFreezerTemp: -18.0,
      coolingMode: 'optimal',
      doorOpen: false,
      compressorActive: false,
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      targetFridgeTemp: 4.0,
      targetFreezerTemp: -18.0,
      coolingMode: 'optimal'
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-02/refrigerator/fridge-001/command',
      stateTopic: 'smarthome/esp32-node-02/refrigerator/fridge-001/state'
    },
    energyRating: 180 // Watts
  },
  {
    id: 'washer-001',
    userId: 'user-001',
    name: 'EcoSilence Washing Machine',
    type: 'washing_machine',
    room: 'Kitchen',
    deviceId: 'esp32-node-02',
    features: {
      cycleMonitoring: true,
      programs: ['Quick 30', 'Cotton Eco', 'Synthetics', 'Delicates', 'Spin & Drain'],
      spinSpeeds: [400, 800, 1000, 1200, 1400],
      delayStart: true
    },
    hardware: {
      nodeId: 'esp32-node-02',
      nodeName: 'ESP32 #2 (Hall & Kitchen)',
      outputPin: 'GPIO 25 (LED) + TB6612 Motor B (GPIO 4 PWMB, 16 BIN1, 17 BIN2)',
      outputType: 'Status LED + TB6612FNG Motor B',
      buttonPin: 'GPIO 23',
      buttonType: 'Tactile Button (Active LOW, INPUT_PULLUP)'
    },
    reportedState: {
      power: false,
      status: 'idle',
      program: 'Cotton Eco',
      spinSpeed: 1200,
      temp: 40,
      progress: 0,
      remainingMinutes: 0,
      cycleStage: 'Ready to start',
      doorLocked: false,
      lastUpdated: new Date().toISOString()
    },
    desiredState: {
      power: false,
      status: 'idle',
      program: 'Cotton Eco',
      spinSpeed: 1200
    },
    topicConfig: {
      commandTopic: 'smarthome/esp32-node-02/washing-machine/washer-001/command',
      stateTopic: 'smarthome/esp32-node-02/washing-machine/washer-001/state'
    },
    energyRating: 850 // Watts
  }
];

export const defaultIRCommands = [
  // AC Commands
  {
    id: 'ir-ac-pwr',
    applianceId: 'ac-001',
    buttonName: 'Power',
    buttonType: 'power',
    protocol: 'DAIKIN176',
    bits: 176,
    data: '0x111E00041817DA11',
    rawTimings: [
      5232, 2086, 434, 1722, 430, 684, 404, 680, 404, 682,
      402, 1720, 432, 682, 404, 680, 406, 682, 404, 680,
      408, 1718, 432, 682, 404, 1722, 432, 1722, 434, 680,
      406, 1720, 434, 1720, 434, 1720, 434, 1720, 436, 1720,
      434, 678, 404, 1720, 434, 682, 404, 680, 406, 680,
      404, 682, 402, 682, 402, 684, 402, 1724, 430, 1722,
      430, 682, 402, 684, 402, 684, 402, 682, 402, 684,
      400, 1726, 428, 662, 424, 660, 424, 658, 424, 660,
      424, 662, 422, 664, 422, 664, 420, 664, 424, 662,
      422, 664, 420, 664, 420, 666, 394, 692, 392, 692,
      396, 1758, 392, 1760, 394, 1760, 396, 1760, 392, 692,
      394, 692, 394, 690, 394, 29796, 5198, 2126, 394, 1762,
      390, 694, 390, 694, 392, 692, 394, 1760, 394, 692,
      392, 694, 392, 694, 392, 692, 392, 1764, 392, 692,
      392, 1762, 392, 1764, 390, 694, 392, 1764, 392, 1760,
      392, 1764, 392, 1762, 392, 1762, 390, 694, 392, 1762,
      392, 694, 390, 698, 390, 694, 390, 696, 390, 694,
      390, 694, 390, 1764, 390, 1764, 390, 696, 390, 694,
      392, 694, 390, 696, 390, 692, 392, 694, 392, 694,
      392, 692, 392, 694, 392, 694, 392, 694, 390, 1764,
      390, 1762, 392, 696, 388, 694, 392, 1762, 392, 694,
      390, 1764, 388, 698, 390, 694, 386, 700, 386, 698
    ],
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-ac-tup',
    applianceId: 'ac-001',
    buttonName: 'Temp Up',
    buttonType: 'temp_up',
    protocol: 'NEC',
    bits: 32,
    data: '0x20DF40BF',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-ac-tdn',
    applianceId: 'ac-001',
    buttonName: 'Temp Down',
    buttonType: 'temp_down',
    protocol: 'NEC',
    bits: 32,
    data: '0x20DFC03F',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-ac-mode',
    applianceId: 'ac-001',
    buttonName: 'Mode',
    buttonType: 'mode',
    protocol: 'NEC',
    bits: 32,
    data: '0x20DF00FF',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-ac-fan',
    applianceId: 'ac-001',
    buttonName: 'Fan Speed',
    buttonType: 'fan_speed',
    protocol: 'NEC',
    bits: 32,
    data: '0x20DF807F',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-ac-swing',
    applianceId: 'ac-001',
    buttonName: 'Swing',
    buttonType: 'swing',
    protocol: 'NEC',
    bits: 32,
    data: '0x20DF20DF',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  // TV Commands
  {
    id: 'ir-tv-pwr',
    applianceId: 'tv-001',
    buttonName: 'Power',
    buttonType: 'power',
    protocol: 'Sony',
    bits: 12,
    data: '0xA90',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-vup',
    applianceId: 'tv-001',
    buttonName: 'Volume +',
    buttonType: 'volume_up',
    protocol: 'Sony',
    bits: 12,
    data: '0x490',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-vdn',
    applianceId: 'tv-001',
    buttonName: 'Volume -',
    buttonType: 'volume_down',
    protocol: 'Sony',
    bits: 12,
    data: '0xC90',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-mute',
    applianceId: 'tv-001',
    buttonName: 'Mute',
    buttonType: 'mute',
    protocol: 'Sony',
    bits: 12,
    data: '0x290',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-chup',
    applianceId: 'tv-001',
    buttonName: 'Channel +',
    buttonType: 'ch_up',
    protocol: 'Sony',
    bits: 12,
    data: '0x090',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-chdn',
    applianceId: 'tv-001',
    buttonName: 'Channel -',
    buttonType: 'ch_down',
    protocol: 'Sony',
    bits: 12,
    data: '0x890',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-ch1',
    applianceId: 'tv-001',
    buttonName: 'Channel 1',
    buttonType: 'channel_1',
    protocol: 'Sony',
    bits: 12,
    data: '0x010',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-ch2',
    applianceId: 'tv-001',
    buttonName: 'Channel 2',
    buttonType: 'channel_2',
    protocol: 'Sony',
    bits: 12,
    data: '0x810',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-ch3',
    applianceId: 'tv-001',
    buttonName: 'Channel 3',
    buttonType: 'channel_3',
    protocol: 'Sony',
    bits: 12,
    data: '0x410',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-ch4',
    applianceId: 'tv-001',
    buttonName: 'Channel 4',
    buttonType: 'channel_4',
    protocol: 'Sony',
    bits: 12,
    data: '0xC10',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-ch5',
    applianceId: 'tv-001',
    buttonName: 'Channel 5',
    buttonType: 'channel_5',
    protocol: 'Sony',
    bits: 12,
    data: '0x210',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-home',
    applianceId: 'tv-001',
    buttonName: 'Home',
    buttonType: 'home',
    protocol: 'Sony',
    bits: 12,
    data: '0x190',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-src',
    applianceId: 'tv-001',
    buttonName: 'Source',
    buttonType: 'source',
    protocol: 'Sony',
    bits: 12,
    data: '0xA50',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-menu',
    applianceId: 'tv-001',
    buttonName: 'Menu',
    buttonType: 'menu',
    protocol: 'Sony',
    bits: 12,
    data: '0x070',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-back',
    applianceId: 'tv-001',
    buttonName: 'Back',
    buttonType: 'back',
    protocol: 'Sony',
    bits: 12,
    data: '0xC70',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-ok',
    applianceId: 'tv-001',
    buttonName: 'OK',
    buttonType: 'select',
    protocol: 'Sony',
    bits: 12,
    data: '0xA70',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-up',
    applianceId: 'tv-001',
    buttonName: 'Up',
    buttonType: 'nav_up',
    protocol: 'Sony',
    bits: 12,
    data: '0x2F0',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-down',
    applianceId: 'tv-001',
    buttonName: 'Down',
    buttonType: 'nav_down',
    protocol: 'Sony',
    bits: 12,
    data: '0xAF0',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-left',
    applianceId: 'tv-001',
    buttonName: 'Left',
    buttonType: 'nav_left',
    protocol: 'Sony',
    bits: 12,
    data: '0x2D0',
    isLearned: true,
    lastTested: new Date().toISOString()
  },
  {
    id: 'ir-tv-right',
    applianceId: 'tv-001',
    buttonName: 'Right',
    buttonType: 'nav_right',
    protocol: 'Sony',
    bits: 12,
    data: '0xCD0',
    isLearned: true,
    lastTested: new Date().toISOString()
  }
];

export const defaultSensorReadings = [
  // Generate historical temperature readings for Refrigerator
  ...Array.from({ length: 24 }).map((_, i) => {
    const time = new Date(Date.now() - (23 - i) * 3600 * 1000).toISOString();
    return {
      id: `sr-fridge-${i}`,
      applianceId: 'fridge-001',
      sensorType: 'temperature',
      readingValue: +(3.2 + Math.sin(i / 2) * 0.8).toFixed(1),
      unit: '°C',
      zone: 'fridge',
      timestamp: time
    };
  }),
  ...Array.from({ length: 24 }).map((_, i) => {
    const time = new Date(Date.now() - (23 - i) * 3600 * 1000).toISOString();
    return {
      id: `sr-freezer-${i}`,
      applianceId: 'fridge-001',
      sensorType: 'temperature',
      readingValue: +(-18.5 + Math.cos(i / 3) * 0.9).toFixed(1),
      unit: '°C',
      zone: 'freezer',
      timestamp: time
    };
  })
];

export const defaultAutomationRules = [
  {
    id: 'auto-001',
    name: 'Good Morning Scene',
    description: 'Turn on Living Room Light at 50% warm brightness and start AC at 24°C',
    triggerType: 'time',
    triggerConfig: { time: '07:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
    actions: [
      { applianceId: 'light-001', action: 'set', payload: { power: true, brightness: 50, colorTemp: 3000 } },
      { applianceId: 'ac-001', action: 'set', payload: { power: true, temperature: 24, mode: 'cool' } }
    ],
    isEnabled: true,
    lastTriggered: new Date(Date.now() - 43200000).toISOString()
  },
  {
    id: 'auto-002',
    name: 'High Temperature Protection',
    description: 'If room temperature rises above 28°C, activate AC cooling automatically',
    triggerType: 'sensor',
    triggerConfig: { sensorType: 'room_temperature', condition: '>', threshold: 28 },
    actions: [
      { applianceId: 'ac-001', action: 'set', payload: { power: true, temperature: 22, mode: 'cool' } }
    ],
    isEnabled: false,
    lastTriggered: null
  },
  {
    id: 'auto-003',
    name: 'Bedtime All Off',
    description: 'Turn off entertainment system and main chandelier at 23:30',
    triggerType: 'time',
    triggerConfig: { time: '23:30', days: ['All'] },
    actions: [
      { applianceId: 'light-001', action: 'set', payload: { power: false } },
      { applianceId: 'tv-001', action: 'set', payload: { power: false } },
      { applianceId: 'light-002', action: 'set', payload: { power: true, brightness: 10 } }
    ],
    isEnabled: true,
    lastTriggered: new Date(Date.now() - 86400000).toISOString()
  }
];
