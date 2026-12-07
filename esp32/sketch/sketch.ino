/**
 * @file sketch.ino
 * @brief EDITH Home ESP32 Edge Node Firmware (Node 1 - Bedroom Suite)
 *
 * REQUIRED DEFINES in secrets.h:
 * - WIFI_SSID        : Wi-Fi network SSID (STA mode)
 * - WIFI_PASSWORD    : Wi-Fi network password (STA mode)
 * - AP_PASSWORD      : SoftAP WPA2 password (min 8 characters)
 * - API_KEY          : Secret pre-shared key for REST API auth (X-Device-Key)
 * - MQTT_USER        : MQTT username (typically DEVICE_ID "esp32-node-01")
 * - MQTT_PASS        : MQTT device password
 * - ALLOWED_ORIGIN   : CORS Allowed Origin (e.g. "http://localhost:5173" or "")
 *
 * Implements dual-mode networking (SoftAP + Station), RESTful API,
 * MQTT bidirectional state synchronization, active-low button debouncing,
 * PWM dimmer/motor modulation, DHT22 telemetry, and 38kHz IR transceiving.
 */

#include <Arduino.h>
#include <soc/gpio_struct.h>
#include <Wire.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <IRrecv.h>
#include <IRsend.h>
#include <IRutils.h>
#include <IRac.h>
#include <Preferences.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_INA219.h>
#define HAS_OLED 1
#include "channel_animations.h"
#if __has_include("secrets.h")
  #include "secrets.h"
#endif

#ifndef WIFI_SSID
  #error "WIFI_SSID must be defined in secrets.h"
#endif
#ifndef WIFI_PASSWORD
  #error "WIFI_PASSWORD must be defined in secrets.h"
#endif
#ifndef AP_PASSWORD
  #error "AP_PASSWORD must be defined in secrets.h (minimum 8 characters)"
#endif
#ifndef API_KEY
  #error "API_KEY must be defined in secrets.h"
#endif
#ifndef MQTT_USER
  #error "MQTT_USER must be defined in secrets.h"
#endif
#ifndef MQTT_PASS
  #error "MQTT_PASS must be defined in secrets.h"
#endif
#ifndef ALLOWED_ORIGIN
  #define ALLOWED_ORIGIN ""
#endif

// -----------------------------------------------------------------------------
// Network & Broker Configuration
// -----------------------------------------------------------------------------
#define AP_SSID             "esp32-bedroom"
#define AP_CHANNEL          1

#define MQTT_BROKER         "192.168.137.1" // Set to your laptop LAN or Hotspot IP
#define MQTT_PORT           1883
#define DEVICE_ID           "esp32-node-01"
#define FIRMWARE_VERSION    "v3.3.0-bedroom"

static Preferences mqttPrefs;
static String currentMqttBroker = MQTT_BROKER;
static uint16_t currentMqttPort = MQTT_PORT;

// Network Instances
static WebServer server(80);
static WiFiClient espClient;
static PubSubClient client(espClient);

// -----------------------------------------------------------------------------
// Security & Validation Helpers
// -----------------------------------------------------------------------------
void sendCorsHeaders();

static bool constantTimeCompare(const String& input, const char* expected) {
    if (expected == nullptr) return false;
    size_t inLen = input.length();
    size_t expLen = strlen(expected);
    if (inLen != expLen) return false;
    volatile unsigned char diff = 0;
    for (size_t i = 0; i < expLen; i++) {
        diff |= (unsigned char)input[i] ^ (unsigned char)expected[i];
    }
    return (diff == 0);
}

static bool checkAuth() {
    String key = "";
    if (server.hasHeader("X-Device-Key")) {
        key = server.header("X-Device-Key");
    } else if (server.hasArg("key")) {
        key = server.arg("key");
    }
    return (key.length() > 0 && constantTimeCompare(key, API_KEY));
}

static bool requireAuth() {
    if (checkAuth()) {
        return true;
    }
    sendCorsHeaders();
    server.send(401, "application/json", "{\"success\":false,\"error\":\"Unauthorized: Invalid or missing API key\"}");
    return false;
}

static bool isValidBroker(const String& broker) {
    if (broker.length() == 0 || broker.length() > 64) return false;
    for (size_t i = 0; i < broker.length(); i++) {
        char c = broker[i];
        if (!isalnum(c) && c != '.' && c != '-' && c != '_') return false;
    }
    return true;
}

static bool isValidPort(long port) {
    return (port >= 1 && port <= 65535);
}

static bool isValidSsid(const String& ssid) {
    return (ssid.length() > 0 && ssid.length() <= 32);
}

static bool isValidWifiPass(const String& pass) {
    return (pass.length() <= 63);
}

// -----------------------------------------------------------------------------
// Hardware GPIO Pinout Assignments (ESP32 #1 - Bedroom Node)
// -----------------------------------------------------------------------------
// Outputs: Status Indicators & Lights
#define PIN_LIGHT_LED       32   // Bedroom Normal Light output (PWM / Relay, GPIO 32)
#define PIN_NIGHT_LAMP_LED  33   // Bedside Night Lamp output (PWM Warm LED, GPIO 33)
#define PIN_AC_LED          25   // Climate AC status indicator LED (GPIO 25)

// Environmental & I2C OLED Display (4-pin SSD1306)
#define PIN_DHT_SENSOR      27   // DHT22 ambient temperature & humidity (GPIO 27)
#define PIN_OLED_SDA        21   // 4-pin I2C OLED SDA (GPIO 21)
#define PIN_OLED_SCL        22   // 4-pin I2C OLED SCL (GPIO 22)

// Infrared Subsystem (VS1838B 3-Pin Receiver + Dual IR Transmitters)
#define PIN_IR_RECEIVER     14   // VS1838B 38kHz IR Receiver (GPIO 14: Pin 1 OUT/Signal)
#define PIN_IR_TX_AC        19   // Dedicated 940nm IR Blaster for Room AC (GPIO 19, aimed at physical AC)
#define PIN_IR_TX_TV        15   // Dedicated 940nm IR Blaster for Virtual TV (GPIO 15, aimed at VS1838B)

// TB6612FNG Dual H-Bridge Motor Driver
#define PIN_MOTOR_STBY      -1   // TB6612 STBY pin tied directly to 3.3V
// Motor A: Master Ceiling Fan (Moved from GPIO 12 to GPIO 23 to avoid 1.8V flash strapping freeze)
#define PIN_FAN_PWMA        23   // Fan motor PWM speed control (GPIO 23: Safe, no boot-lock)
#define PIN_FAN_AIN1        13   // Fan motor direction IN1 (GPIO 13)
#define PIN_FAN_AIN2        -1   // Wire TB6612 AIN2 directly to GND (forward run)

// Motor B: Washing Machine Drum Motor (Moved to ESP32 #2: PWMB=GPIO 4, BIN1=GPIO 16, BIN2=GPIO 17)
#define PIN_WASHER_PWMB     -1
#define PIN_WASHER_BIN1     -1
#define PIN_WASHER_BIN2     -1

// Tactile Push Buttons (Active LOW, all on standard GPIOs with internal INPUT_PULLUP!)
#define PIN_BTN_LIGHT       4    // Bedroom Normal Light button (GPIO 4 to GND)
#define PIN_BTN_AC          17   // AC Power button (GPIO 17 to GND)
#define PIN_BTN_NIGHT_LAMP  16   // Bedside Night Lamp button (GPIO 16 to GND)
#define PIN_BTN_FAN         18   // Master Fan button (GPIO 18 to GND)
#define PIN_BTN_TV          5    // Smart TV button (GPIO 5 to GND)

// PWM Timer & Frequency Configuration
#define PWM_LIGHT_CHANNEL   0
#define PWM_NIGHT_CHANNEL   3
#define PWM_FREQUENCY       5000 // 5 kHz PWM frequency
#define PWM_RESOLUTION      8    // 8-bit resolution (0-255)

#define PWM_FAN_CHANNEL     1
#define PWM_FAN_FREQUENCY   1000 // 1 kHz PWM frequency for DC motor torque
#define PWM_FAN_RESOLUTION  8

#define PWM_WASHER_CHANNEL  2
#define PWM_WASHER_FREQUENCY 1000 // 1 kHz PWM frequency for Washer motor
#define PWM_WASHER_RESOLUTION 8

// Motor PWM Range: 60 (tested starting torque) to 255 (full speed)
#define MOTOR_MAX_DUTY      255  // Full speed PWM (tested working)
#define MOTOR_MIN_DUTY      60   // Starting torque PWM (verified working test config)
#define MOTOR_3V_MAX_DUTY   255
#define MOTOR_3V_MIN_DUTY   60

// MQTT Topics
#define TOPIC_STATUS        "smarthome/" DEVICE_ID "/status"
#define TOPIC_AVAILABILITY  "smarthome/" DEVICE_ID "/availability"
#define TOPIC_IR_LEARN_REQ  "smarthome/" DEVICE_ID "/ir/learn/request"
#define TOPIC_IR_LEARN_RES  "smarthome/" DEVICE_ID "/ir/learn/result"
#define TOPIC_IR_SEND_REQ   "smarthome/" DEVICE_ID "/ir/send/request"
#define TOPIC_IR_SEND_RES   "smarthome/" DEVICE_ID "/ir/send/result"

// Unified Appliance States (ESP32 #1 - Bedroom + Washer Motor)
static bool lightPower = false;
static int  lightBrightness = 80;

static bool nightLampPower = false;
static int  nightLampBrightness = 40;

static bool fanPower = false;
static int  fanSpeed = 65;
static bool fanForward = true;

static bool acPower = false;
static int  acTargetTemp = 22;
static bool tvPower = false;
static int  tvVolume = 25;
static bool tvMuted = false;
static String tvSource = "HDMI 1";
static int  tvChannel = 1;
static String tvLastAction = "STANDBY";

static bool washerPower = false;
static String washerStatus = "idle";
static int  washerAgitatePhase = 0;      // 0: CW, 1: Pause, 2: CCW, 3: Pause
static unsigned long lastWasherPhase = 0;

void updateFanHardware();

#if HAS_OLED
static Adafruit_SSD1306 oledDisplay(128, 64, &Wire, -1);
#endif

// INA219 DC Power Sensor Configuration (Node 1 - Motor Driver Supply: TB6612FNG VM for Fan)
#define INA219_SENSOR_ID    "power-fan"
#define INA219_APPLIANCE_ID "fan-001"
#define INA219_I2C_ADDRESS  0x40
#define INA219_CALIBRATION  setCalibration_32V_2A
static Adafruit_INA219 ina219(INA219_I2C_ADDRESS);
static bool ina219Active = false;

// -----------------------------------------------------------------------------
// PWM & TB6612FNG Motor Driver Abstraction (Compatible with ESP32 Core 2.x and Core 3.x)
// -----------------------------------------------------------------------------
static void setupPwmLight() {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcAttach(PIN_LIGHT_LED, PWM_FREQUENCY, PWM_RESOLUTION);
    ledcAttach(PIN_NIGHT_LAMP_LED, PWM_FREQUENCY, PWM_RESOLUTION);
#else
    ledcSetup(PWM_LIGHT_CHANNEL, PWM_FREQUENCY, PWM_RESOLUTION);
    ledcAttachPin(PIN_LIGHT_LED, PWM_LIGHT_CHANNEL);
    ledcSetup(PWM_NIGHT_CHANNEL, PWM_FREQUENCY, PWM_RESOLUTION);
    ledcAttachPin(PIN_NIGHT_LAMP_LED, PWM_NIGHT_CHANNEL);
#endif
}

static void setLightPwm(int duty) {
    int effectiveDuty = (duty > 0 && duty >= 200) ? 255 : duty;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcWrite(PIN_LIGHT_LED, effectiveDuty);
#else
    ledcWrite(PWM_LIGHT_CHANNEL, effectiveDuty);
#endif
}

static void setNightLampPwm(int duty) {
    int effectiveDuty = (duty > 0 && duty >= 200) ? 255 : duty;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcWrite(PIN_NIGHT_LAMP_LED, effectiveDuty);
#else
    ledcWrite(PWM_NIGHT_CHANNEL, effectiveDuty);
#endif
}

// Motor A (Fan) Speed & Direction Control (TB6612FNG: PWMA = GPIO 23, AIN1 = GPIO 13, AIN2 = GND)
static void setFanPwm(int duty) {
    if (duty > 0) {
        if (PIN_MOTOR_STBY >= 0) digitalWrite(PIN_MOTOR_STBY, HIGH);
        digitalWrite(PIN_FAN_AIN1, HIGH);
        if (PIN_FAN_AIN2 >= 0) digitalWrite(PIN_FAN_AIN2, LOW);
        analogWrite(PIN_FAN_PWMA, constrain(duty, 0, 255));
    } else {
        digitalWrite(PIN_FAN_AIN1, LOW);
        if (PIN_FAN_AIN2 >= 0) digitalWrite(PIN_FAN_AIN2, LOW);
        analogWrite(PIN_FAN_PWMA, 0);
    }
}

static void setFanDirection(bool /*forward*/) {
    // Reverse mode disabled: fan always runs in forward direction
    fanForward = true;
}

// Motor B (Washer) Control: dir = 1 (CW), -1 (CCW), 0 (Stop/Coast)
static void setWasherMotor(int duty, int dir) {
    if (PIN_WASHER_BIN1 < 0 || PIN_WASHER_BIN2 < 0) return;
    if (duty > 0 && dir != 0) {
        if (dir > 0) {
            digitalWrite(PIN_WASHER_BIN1, HIGH);
            digitalWrite(PIN_WASHER_BIN2, LOW);
        } else {
            digitalWrite(PIN_WASHER_BIN1, LOW);
            digitalWrite(PIN_WASHER_BIN2, HIGH);
        }
        if (PIN_WASHER_PWMB >= 0) {
            analogWrite(PIN_WASHER_PWMB, duty);
        }
    } else {
        digitalWrite(PIN_WASHER_BIN1, LOW);
        digitalWrite(PIN_WASHER_BIN2, LOW);
        if (PIN_WASHER_PWMB >= 0) {
            analogWrite(PIN_WASHER_PWMB, 0);
        }
    }
}

static void setupMotorDriver() {
    // Enable module Standby pin if assigned (otherwise STBY wired to 3.3V)
    if (PIN_MOTOR_STBY >= 0) {
        pinMode(PIN_MOTOR_STBY, OUTPUT);
        digitalWrite(PIN_MOTOR_STBY, HIGH);
    }

    // Initialize Motor A (Fan) direction and PWM pins
    pinMode(PIN_FAN_AIN1, OUTPUT);
    digitalWrite(PIN_FAN_AIN1, LOW);
    if (PIN_FAN_AIN2 >= 0) {
        pinMode(PIN_FAN_AIN2, OUTPUT);
        digitalWrite(PIN_FAN_AIN2, LOW);
    }
    pinMode(PIN_FAN_PWMA, OUTPUT);
    analogWrite(PIN_FAN_PWMA, 0);

    // Initialize Motor B (Washer) direction pins if assigned
    if (PIN_WASHER_BIN1 >= 0) {
        pinMode(PIN_WASHER_BIN1, OUTPUT);
        digitalWrite(PIN_WASHER_BIN1, LOW);
    }
    if (PIN_WASHER_BIN2 >= 0) {
        pinMode(PIN_WASHER_BIN2, OUTPUT);
        digitalWrite(PIN_WASHER_BIN2, LOW);
    }

    // Initialize Motor B (Washer) PWM pin if assigned
    if (PIN_WASHER_PWMB >= 0) {
        pinMode(PIN_WASHER_PWMB, OUTPUT);
        analogWrite(PIN_WASHER_PWMB, 0);
    }

    setFanPwm(0);
    setWasherMotor(0, 0);
}

// -----------------------------------------------------------------------------
// Hardware Instances & State Variables
// -----------------------------------------------------------------------------
static DHT dht22(PIN_DHT_SENSOR, DHT22);
static DHT dht11(PIN_DHT_SENSOR, DHT11);
static IRrecv irrecv(PIN_IR_RECEIVER, 1024, 50, true);
static IRsend irsendAC(PIN_IR_TX_AC, false, true);
static IRac   acHelper(PIN_IR_TX_AC, false, true);
static IRsend irsendTV(PIN_IR_TX_TV);
static decode_results results;

// Persistent AC state struct for dynamic temperature and frame generation
struct AcStateConfig {
    bool power = false;
    stdAc::opmode_t mode = stdAc::opmode_t::kCool;
    float degrees = 24.0f;
    stdAc::fanspeed_t fan = stdAc::fanspeed_t::kAuto;
    stdAc::swingv_t swingv = stdAc::swingv_t::kOff;
};
static AcStateConfig acState;
static Preferences acPrefs;
static decode_type_t learnedAcProtocol = DAIKIN176;
static int16_t learnedAcModel = -1;

#define CAPTURE_BUFFER_SIZE 1024
#define TIMEOUT 50

// Working signal storage in ESP32 RAM (matches tested working logic)
static uint64_t savedHex = 0;
static uint16_t savedBits = 0;
decode_type_t savedProtocol = UNKNOWN;
static uint16_t savedRaw[CAPTURE_BUFFER_SIZE];
static uint16_t savedRawLength = 0;
static bool signalSaved = false;

// Pre-saved Daikin176 AC signal from verified hardware test
static const uint16_t defaultDaikinRaw[] PROGMEM = {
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
};

// Sensor Readings Cache (Initializes as NAN - populated only by actual sensor telemetry)
static float currentTemperature = NAN;
static float currentHumidity = NAN;
static bool  dhtSensorValid = false;

// Dynamic Wi-Fi STA Configuration
static String customStaSSID = WIFI_SSID;
static String customStaPass = WIFI_PASSWORD;
static bool staConnecting = false;
static unsigned long staConnectStartTime = 0;
static unsigned long nextStaRetry = 0;

// IR Learning State
static bool isLearningActive = false;
static unsigned long learningTimeout = 0;
static char activeRequestId[64] = "";
static char activeApplianceId[64] = "";
static char activeButtonName[64] = "";
static char activeButtonType[64] = "";
static bool hasNewIrCode = false;
static uint32_t currentCaptureId = 0;
static String lastCapturedProtocol = "";
static uint16_t lastCapturedBits = 0;
static String lastCapturedCode = "";
static String lastCapturedAcState = "";
static uint16_t lastCapturedStateBytes = 0;
static uint16_t lastRawTimings[CAPTURE_BUFFER_SIZE];
static uint16_t lastRawTimingsCount = 0;

// Timers
static unsigned long lastReconnectAttempt = 0;
static unsigned long lastSensorPoll = 0;

// Function Prototypes
void printRawData();
void transmitSavedSignal();
void processSerialCommands();
void initDefaultIrSignal();
void loadAcConfigFromNVS();
void saveAcConfigToNVS(decode_type_t proto, int16_t model);
bool blastAcStateIR();
void publishMqttMessage(const char* topic, JsonDocument& doc);
void publishAllStates();
void startIrLearningMode(const char* requestId, const char* applianceId, const char* buttonName, const char* buttonType);
void sendIrCommand(JsonDocument& doc);
void handleApiIrSendPost();
void handleApiIrCaptured();
void toggleLightPower();
void toggleNightLampPower();
void toggleWasherPower();
void toggleTvPower();
void toggleAcPower();
void toggleFanPower();
void updateFanHardware();
void initOled();
void handleLightCommand(const char* applianceId, JsonDocument& doc);
void handleFanCommand(const char* applianceId, JsonDocument& doc);
void handleWasherCommand(const char* applianceId, JsonDocument& doc);
void handleTvCommand(const char* applianceId, JsonDocument& doc);
void handleAcCommand(const char* applianceId, JsonDocument& doc);
void publishTvState(const String& lastAction);
bool sendTvIrCode(uint64_t code, uint16_t bits = 12);
void sendSonyBaseband(uint8_t pin, uint64_t data, uint16_t nbits);
void sendCorsHeaders();

// -----------------------------------------------------------------------------
// Debounced Tactile Button Management
// -----------------------------------------------------------------------------
struct PhysicalButton {
    uint8_t pin;
    void (*onPress)();
    int lastReading;
    int stableState;
    unsigned long lastDebounceTime;
};

void toggleLightPower();
void toggleNightLampPower();
void toggleFanPower();
void toggleAcPower();
void toggleTvPower();
void toggleWasherPower();
void showStandbyScreen();
void showTvCommandOnOled(const String& btnName, bool irDetected = true);

static PhysicalButton buttons[] = {
    { PIN_BTN_LIGHT,      toggleLightPower,     HIGH, HIGH, 0 },
    { PIN_BTN_NIGHT_LAMP, toggleNightLampPower, HIGH, HIGH, 0 },
    { PIN_BTN_FAN,        toggleFanPower,       HIGH, HIGH, 0 },
    { PIN_BTN_AC,         toggleAcPower,        HIGH, HIGH, 0 },
    { PIN_BTN_TV,         toggleTvPower,        HIGH, HIGH, 0 }
};
static const size_t NUM_BUTTONS = sizeof(buttons) / sizeof(buttons[0]);
static const unsigned long DEBOUNCE_DELAY_MS = 50;
static unsigned long lastActuatorActionTime = 0; // EMI noise protection lockout

static void updatePhysicalButtons() {
    unsigned long now = millis();

    // Ignore floating button pin noise / EMI spikes caused by relay or motor switching (600ms lockout)
    if (now - lastActuatorActionTime < 600) {
        return;
    }

    for (size_t i = 0; i < NUM_BUTTONS; i++) {
        int reading = digitalRead(buttons[i].pin);
        if (reading != buttons[i].lastReading) {
            buttons[i].lastDebounceTime = now;
        }
        if ((now - buttons[i].lastDebounceTime) > DEBOUNCE_DELAY_MS) {
            if (reading != buttons[i].stableState) {
                buttons[i].stableState = reading;
                if (buttons[i].stableState == LOW) {
                    if (buttons[i].onPress != nullptr) {
                        lastActuatorActionTime = now;
                        buttons[i].onPress();
                    }
                }
            }
        }
        buttons[i].lastReading = reading;
    }
}

// -----------------------------------------------------------------------------
// Appliance Actuator Handlers
// -----------------------------------------------------------------------------

void updateFanHardware() {
    if (fanPower && fanSpeed > 0) {
        // Map speed 1-100% to duty 60-255 (verified working hardware test range)
        int duty = map(constrain(fanSpeed, 1, 100), 1, 100, MOTOR_MIN_DUTY, MOTOR_MAX_DUTY);
        setFanPwm(duty);
        Serial.printf("[Hardware] Fan Motor (PWMA GPIO 23, AIN1 GPIO 13, AIN2 GND): duty=%d/%d (speed=%d%%, power=%d)\n", 
                      duty, MOTOR_MAX_DUTY, fanSpeed, fanPower);
    } else {
        setFanPwm(0);
        Serial.println("[Hardware] Fan Motor: stopped (power OFF)");
    }
}

void toggleLightPower() {
    lastActuatorActionTime = millis();
    lightPower = !lightPower;
    setLightPwm(lightPower ? map(lightBrightness, 0, 100, 0, 255) : 0);
    Serial.printf("[Button] GPIO 4 Bedroom Normal Light toggled: %s (%d%%)\n", lightPower ? "ON" : "OFF", lightBrightness);

    StaticJsonDocument<256> doc;
    doc["power"] = lightPower;
    doc["brightness"] = lightBrightness;
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/light/light-003/state", DEVICE_ID);
    publishMqttMessage(topic, doc);
}

void toggleNightLampPower() {
    lastActuatorActionTime = millis();
    nightLampPower = !nightLampPower;
    setNightLampPwm(nightLampPower ? map(nightLampBrightness, 0, 100, 0, 255) : 0);
    Serial.printf("[Button] GPIO 16 Bedside Night Lamp toggled: %s (%d%%)\n", nightLampPower ? "ON" : "OFF", nightLampBrightness);

    StaticJsonDocument<256> doc;
    doc["power"] = nightLampPower;
    doc["brightness"] = nightLampBrightness;
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/light/light-002/state", DEVICE_ID);
    publishMqttMessage(topic, doc);
}

void toggleWasherPower() {
    washerPower = !washerPower;
    if (!washerPower) {
        washerStatus = "idle";
        washerAgitatePhase = 0;
        setWasherMotor(0, 0);
    } else {
        washerStatus = "running";
        washerAgitatePhase = 0;
        lastWasherPhase = millis();
    }
    Serial.printf("[Washer Motor] Node 1 TB6612 Motor B toggled: %s\n", washerPower ? "RUNNING" : "STOPPED");

    StaticJsonDocument<256> doc;
    doc["power"] = washerPower;
    doc["status"] = washerStatus;
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/washing-machine/washer-001/state", DEVICE_ID);
    publishMqttMessage(topic, doc);
}


void initOled() {
#if HAS_OLED
    Wire.begin(PIN_OLED_SDA, PIN_OLED_SCL);
    // Try primary I2C address 0x3C, fallback to 0x3D
    bool oledFound = oledDisplay.begin(SSD1306_SWITCHCAPVCC, 0x3C);
    if (!oledFound) {
        oledFound = oledDisplay.begin(SSD1306_SWITCHCAPVCC, 0x3D);
    }

    if (!oledFound) {
        Serial.println("[OLED] SSD1306 not detected at 0x3C or 0x3D. Check wiring: VCC=3V3, GND=GND, SDA=21, SCL=22.");
        return;
    }
    oledDisplay.clearDisplay();
    oledDisplay.setTextSize(1);
    oledDisplay.setTextColor(SSD1306_WHITE);
    oledDisplay.setCursor(0, 0);
    oledDisplay.println(F("EDITH - NODE 1"));
    oledDisplay.drawLine(0, 9, 127, 9, SSD1306_WHITE);
    oledDisplay.setCursor(0, 16);
    oledDisplay.println(F("Bedroom Suite"));
    oledDisplay.setCursor(0, 28);
    oledDisplay.println(F("OLED + Dual IR Ready"));
    oledDisplay.setCursor(0, 44);
    oledDisplay.printf("TV Power: %s\n", tvPower ? "ON" : "OFF");
    oledDisplay.setCursor(0, 56);
    if (dhtSensorValid && !isnan(currentTemperature) && !isnan(currentHumidity)) {
        oledDisplay.printf("Temp: %.1fC | Hum: %.0f%%", currentTemperature, currentHumidity);
    } else {
        oledDisplay.print(F("Temp: --.-C | Hum: --%"));
    }
    oledDisplay.display();
    Serial.println("[OLED] SSD1306 128x64 I2C initialized (SDA=21, SCL=22).");
#else
    Serial.println("[OLED] Adafruit_SSD1306 library missing; OLED skipped.");
#endif
}

void showStandbyScreen() {
#if HAS_OLED
    oledDisplay.clearDisplay();
    oledDisplay.setTextColor(SSD1306_WHITE);
    oledDisplay.setTextSize(1);
    oledDisplay.setCursor(0, 0);
    oledDisplay.println(F("EDITH - NODE 1"));
    oledDisplay.drawLine(0, 9, 127, 9, SSD1306_WHITE);

    oledDisplay.setCursor(20, 18);
    oledDisplay.setTextSize(2);
    oledDisplay.println(F("STANDBY"));

    oledDisplay.setTextSize(1);
    oledDisplay.setCursor(0, 38);
    oledDisplay.println(F("TV: OFF (GPIO 5 / IR)"));

    oledDisplay.drawLine(0, 50, 127, 50, SSD1306_WHITE);
    oledDisplay.setCursor(0, 54);
    if (dhtSensorValid && !isnan(currentTemperature) && !isnan(currentHumidity)) {
        oledDisplay.printf("%.1fC | %.0f%% RH | Bed", currentTemperature, currentHumidity);
    } else {
        oledDisplay.print(F("--.-C | --% RH | Bed"));
    }
    oledDisplay.display();
#endif
}

void showTvCommandOnOled(const String& btnName, bool irDetected) {
#if HAS_OLED
    tvLastAction = btnName;

    if (!tvPower) {
        showStandbyScreen();
        return;
    }

    // TV is ON: Render current channel animation with OSD overlay
    updateChannelAnimation(oledDisplay, tvChannel, tvVolume, tvMuted, currentTemperature, currentHumidity);
    Serial.printf("[OLED] Screen updated -> TV: ON, Ch: %d, Cmd: '%s', Vol: %d%%\n", tvChannel, btnName.c_str(), tvVolume);
#else
    Serial.printf("[OLED] Display skipped (Adafruit_SSD1306 library not detected in Arduino IDE). TV: %s\n", tvPower ? "ON" : "OFF");
#endif
}

void publishTvState(const String& lastAction) {
    tvLastAction = lastAction;
    StaticJsonDocument<256> doc;
    doc["power"] = tvPower;
    doc["volume"] = tvVolume;
    doc["isMuted"] = tvMuted;
    doc["source"] = tvSource;
    doc["channel"] = tvChannel;
    doc["lastCommand"] = tvLastAction;
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/tv/tv-001/state", DEVICE_ID);
    publishMqttMessage(topic, doc);
}

void toggleTvPower() {
    tvPower = !tvPower;
    tvLastAction = tvPower ? "POWER ON" : "POWER OFF";
    showTvCommandOnOled(tvLastAction, true);
    Serial.printf("[Button] GPIO 5 TV toggled: %s\n", tvPower ? "ON" : "OFF");
    publishTvState(tvLastAction);
}

static size_t hexStringToBytes(const char* hex, uint8_t* outBytes, size_t maxLen) {
    if (!hex) return 0;
    while (*hex == ' ' || *hex == '\t') hex++;
    if (hex[0] == '0' && (hex[1] == 'x' || hex[1] == 'X')) {
        hex += 2;
    }
    size_t hexLen = strlen(hex);
    size_t byteCount = hexLen / 2;
    if (byteCount > maxLen) byteCount = maxLen;
    for (size_t i = 0; i < byteCount; i++) {
        char buf[3] = { hex[i * 2], hex[i * 2 + 1], '\0' };
        outBytes[i] = (uint8_t)strtoul(buf, NULL, 16);
    }
    return byteCount;
}

void loadAcConfigFromNVS() {
    acPrefs.begin("ac_ir", true);
    int proto = acPrefs.getInt("ac_proto", (int)DAIKIN176);
    int model = acPrefs.getInt("ac_model", -1);
    acPrefs.end();
    if (proto > 0 && proto <= kLastDecodeType) {
        learnedAcProtocol = (decode_type_t)proto;
    } else {
        learnedAcProtocol = DAIKIN176;
    }
    learnedAcModel = (int16_t)model;
    Serial.printf("[AC NVS] Loaded AC protocol: %s (%d), model: %d\n",
                  typeToString(learnedAcProtocol).c_str(), (int)learnedAcProtocol, learnedAcModel);
}

void saveAcConfigToNVS(decode_type_t proto, int16_t model) {
    if (proto == UNKNOWN) return;
    learnedAcProtocol = proto;
    learnedAcModel = model;
    acPrefs.begin("ac_ir", false);
    acPrefs.putInt("ac_proto", (int)proto);
    acPrefs.putInt("ac_model", (int)model);
    acPrefs.end();
    Serial.printf("[AC NVS] Persisted AC protocol: %s (%d), model: %d\n",
                  typeToString(learnedAcProtocol).c_str(), (int)learnedAcProtocol, learnedAcModel);
}

bool blastAcStateIR() {
    irrecv.disableIRIn();
    unsigned long txStart = millis();
    decode_type_t protoToSend = IRac::isProtocolSupported(learnedAcProtocol) ? learnedAcProtocol : DAIKIN176;
    bool sent = acHelper.sendAc(protoToSend, learnedAcModel,
                                acState.power, acState.mode, acState.degrees,
                                /*celsius=*/true, acState.fan, acState.swingv,
                                /*swingh=*/stdAc::swingh_t::kOff,
                                /*quiet=*/false, /*turbo=*/false, /*econo=*/false,
                                /*light=*/false, /*filter=*/false, /*clean=*/false,
                                /*beep=*/false);
    unsigned long txDuration = millis() - txStart;
    delay(50);
    irrecv.enableIRIn();

    String mStr = IRac::opmodeToString(acState.mode);
    mStr.toLowerCase();
    String fStr = IRac::fanspeedToString(acState.fan);
    fStr.toLowerCase();

    Serial.printf("[IR TX] AC power=%s temp=%d mode=%s fan=%s\n",
                  acState.power ? "on" : "off", (int)round(acState.degrees),
                  mStr.c_str(), fStr.c_str());
    Serial.printf("[AC IR Blaster] Protocol=%s, Model=%d, Duration=%lums, Success=%d, GPIO=%d\n",
                  typeToString(protoToSend).c_str(), learnedAcModel, txDuration, sent, PIN_IR_TX_AC);
    return sent;
}

bool sendAcStateFrame(decode_type_t protocol, const uint8_t* stateBytes, size_t nbytes, bool targetPower, int targetTemp = -1) {
    if (!stateBytes || nbytes == 0) return false;

    irrecv.disableIRIn();
    unsigned long txStart = millis();
    bool sent = false;
    int tempOut = targetTemp > 0 ? targetTemp : (int)round(acState.degrees);

    switch (protocol) {
        case DAIKIN176: {
            IRDaikin176 daikin(PIN_IR_TX_AC, false, true);
            daikin.setRaw(stateBytes);
            daikin.setPower(targetPower);
            if (targetTemp >= 16 && targetTemp <= 30) daikin.setTemp(targetTemp);
            daikin.send();
            sent = true;
            tempOut = daikin.getTemp();
            break;
        }
        case DAIKIN: {
            IRDaikinESP daikin(PIN_IR_TX_AC, false, true);
            daikin.setRaw(stateBytes, nbytes);
            daikin.setPower(targetPower);
            if (targetTemp >= 16 && targetTemp <= 30) daikin.setTemp((float)targetTemp);
            daikin.send();
            sent = true;
            tempOut = (int)round(daikin.getTemp());
            break;
        }
        case DAIKIN2: {
            IRDaikin2 daikin(PIN_IR_TX_AC, false, true);
            daikin.setRaw(stateBytes);
            daikin.setPower(targetPower);
            if (targetTemp >= 16 && targetTemp <= 30) daikin.setTemp(targetTemp);
            daikin.send();
            sent = true;
            tempOut = daikin.getTemp();
            break;
        }
        case DAIKIN216: {
            IRDaikin216 daikin(PIN_IR_TX_AC, false, true);
            daikin.setRaw(stateBytes);
            daikin.setPower(targetPower);
            if (targetTemp >= 16 && targetTemp <= 30) daikin.setTemp(targetTemp);
            daikin.send();
            sent = true;
            tempOut = daikin.getTemp();
            break;
        }
        case DAIKIN160: {
            IRDaikin160 daikin(PIN_IR_TX_AC, false, true);
            daikin.setRaw(stateBytes);
            daikin.setPower(targetPower);
            if (targetTemp >= 16 && targetTemp <= 30) daikin.setTemp(targetTemp);
            daikin.send();
            sent = true;
            tempOut = daikin.getTemp();
            break;
        }
        case DAIKIN128: {
            IRDaikin128 daikin(PIN_IR_TX_AC, false, true);
            daikin.setRaw(stateBytes);
            daikin.setPowerToggle(targetPower);
            if (targetTemp >= 16 && targetTemp <= 30) daikin.setTemp(targetTemp);
            daikin.send();
            sent = true;
            tempOut = daikin.getTemp();
            break;
        }
        case DAIKIN152: {
            IRDaikin152 daikin(PIN_IR_TX_AC, false, true);
            daikin.setRaw(stateBytes);
            daikin.setPower(targetPower);
            if (targetTemp >= 16 && targetTemp <= 30) daikin.setTemp(targetTemp);
            daikin.send();
            sent = true;
            tempOut = daikin.getTemp();
            break;
        }
        default: {
            decode_results tempRes;
            tempRes.decode_type = protocol;
            tempRes.bits = nbytes * 8;
            memcpy(tempRes.state, stateBytes, nbytes > kStateSizeMax ? kStateSizeMax : nbytes);
            stdAc::state_t stdState;
            if (IRAcUtils::decodeToState(&tempRes, &stdState)) {
                stdState.power = targetPower;
                if (targetTemp >= 16 && targetTemp <= 30) stdState.degrees = (float)targetTemp;
                sent = acHelper.sendAc(stdState);
                tempOut = (int)round(stdState.degrees);
            } else {
                sent = irsendAC.send(protocol, (uint8_t*)stateBytes, (uint16_t)nbytes);
            }
            break;
        }
    }

    delay(50);
    irrecv.enableIRIn();

    if (sent) {
        acPower = targetPower;
        acState.power = targetPower;
        if (tempOut >= 16 && tempOut <= 30) {
            acTargetTemp = tempOut;
            acState.degrees = (float)tempOut;
        }
        digitalWrite(PIN_AC_LED, acPower ? HIGH : LOW);
        String mStr = IRac::opmodeToString(acState.mode);
        mStr.toLowerCase();
        String fStr = IRac::fanspeedToString(acState.fan);
        fStr.toLowerCase();
        Serial.printf("[IR TX] AC power=%s temp=%d mode=%s fan=%s\n", targetPower ? "on" : "off", tempOut, mStr.c_str(), fStr.c_str());
    }
    return sent;
}

void toggleAcPower() {
    acPower = !acPower;
    acState.power = acPower;
    acState.degrees = (float)constrain(acTargetTemp, 16, 30);
    digitalWrite(PIN_AC_LED, acPower ? HIGH : LOW);
    Serial.printf("[Button] GPIO 17 AC toggled: %s\n", acPower ? "ON" : "OFF");

    bool sent = blastAcStateIR();

    StaticJsonDocument<256> doc;
    doc["power"] = acPower;
    doc["temperature"] = acTargetTemp;
    doc["targetTemperature"] = acTargetTemp;
    doc["irEncodesTemperature"] = true;
    doc["irTransmitted"] = sent;
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/ac/ac-001/state", DEVICE_ID);
    publishMqttMessage(topic, doc);
}

void toggleFanPower() {
    fanPower = !fanPower;
    updateFanHardware();
    Serial.printf("[Button] GPIO 18 Fan toggled: %s (%d%%, %s)\n", 
                  fanPower ? "ON" : "OFF", fanSpeed, fanForward ? "FORWARD" : "REVERSE");

    StaticJsonDocument<256> doc;
    doc["power"] = fanPower;
    doc["speed"] = fanSpeed;
    doc["forward"] = fanForward;
    doc["direction"] = fanForward ? "forward" : "reverse";
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/fan/fan-001/state", DEVICE_ID);
    publishMqttMessage(topic, doc);
}

void handleLightCommand(const char* applianceId, JsonDocument& doc) {
    lastActuatorActionTime = millis();
    String id = String(applianceId);

    if (id == "light-002") {
        if (doc.containsKey("power")) nightLampPower = doc["power"].as<bool>();
        if (doc.containsKey("brightness")) nightLampBrightness = doc["brightness"].as<int>();

        if (nightLampPower) {
            int duty = map(constrain(nightLampBrightness, 0, 100), 0, 100, 0, 255);
            setNightLampPwm(duty);
        } else {
            setNightLampPwm(0);
        }

        Serial.printf("[Command] Bedside Night Lamp: Power=%d, Brightness=%d%%\n", nightLampPower, nightLampBrightness);

        StaticJsonDocument<256> stateDoc;
        stateDoc["power"] = nightLampPower;
        stateDoc["brightness"] = nightLampBrightness;
        char topic[128];
        snprintf(topic, sizeof(topic), "smarthome/%s/light/%s/state", DEVICE_ID, applianceId);
        publishMqttMessage(topic, stateDoc);
        return;
    }

    // Bedroom Normal Light (light-003)
    if (doc.containsKey("power")) lightPower = doc["power"].as<bool>();
    if (doc.containsKey("brightness")) lightBrightness = doc["brightness"].as<int>();

    if (lightPower) {
        int duty = map(constrain(lightBrightness, 0, 100), 0, 100, 0, 255);
        setLightPwm(duty);
    } else {
        setLightPwm(0);
    }

    Serial.printf("[Command] Bedroom Normal Light: Power=%d, Brightness=%d%%\n", lightPower, lightBrightness);

    StaticJsonDocument<256> stateDoc;
    stateDoc["power"] = lightPower;
    stateDoc["brightness"] = lightBrightness;
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/light/%s/state", DEVICE_ID, applianceId);
    publishMqttMessage(topic, stateDoc);
}

void handleFanCommand(const char* applianceId, JsonDocument& doc) {
    if (doc.containsKey("power")) {
        fanPower = doc["power"].as<bool>();
    }
    if (doc.containsKey("speed")) {
        fanSpeed = constrain(doc["speed"].as<int>(), 0, 100);
        if (fanSpeed > 0 && !doc.containsKey("power")) {
            fanPower = true;
        } else if (fanSpeed == 0) {
            fanPower = false;
        }
    }
    if (doc.containsKey("direction")) {
        const char* dir = doc["direction"];
        setFanDirection(strcmp(dir, "reverse") != 0 && strcmp(dir, "ccw") != 0);
    }

    updateFanHardware();

    Serial.printf("[Command] Smart Fan: Power=%d, Speed=%d%%, Dir=%s\n", 
                  fanPower, fanSpeed, fanForward ? "FORWARD" : "REVERSE");

    StaticJsonDocument<256> stateDoc;
    stateDoc["power"] = fanPower;
    stateDoc["speed"] = fanSpeed;
    stateDoc["forward"] = fanForward;
    stateDoc["direction"] = fanForward ? "forward" : "reverse";
    stateDoc["preset"] = (fanSpeed <= 33) ? "Low" : (fanSpeed <= 66) ? "Medium" : "High";
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/fan/%s/state", DEVICE_ID, applianceId);
    publishMqttMessage(topic, stateDoc);
}

void handleWasherCommand(const char* applianceId, JsonDocument& doc) {
    if (doc.containsKey("power")) washerPower = doc["power"].as<bool>();
    if (doc.containsKey("status")) washerStatus = doc["status"].as<String>();

    // Node 1 runs the Washing Machine TB6612 Motor B (Washer indicator LED lives on Node 2)
    if (!washerPower) {
        washerStatus = "idle";
        washerAgitatePhase = 0;
        setWasherMotor(0, 0);
    } else {
        if (!doc.containsKey("status") || washerStatus == "idle") {
            washerStatus = "running";
        }
        washerAgitatePhase = 0;
        lastWasherPhase = millis();
    }

    Serial.printf("[Command] Washing Machine Motor (Node 1): Power=%d, Status=%s\n", washerPower, washerStatus.c_str());

    StaticJsonDocument<256> stateDoc;
    stateDoc["power"] = washerPower;
    stateDoc["status"] = washerStatus;
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/washing-machine/%s/state", DEVICE_ID, applianceId);
    publishMqttMessage(topic, stateDoc);
}

void sendSonyBaseband(uint8_t pin, uint64_t data, uint16_t nbits) {
    pinMode(pin, OUTPUT);
    // Sony protocol: Header mark 2400us, space 600us
    digitalWrite(pin, HIGH);
    delayMicroseconds(2400);
    digitalWrite(pin, LOW);
    delayMicroseconds(600);

    // Sony protocol is LSB first
    for (uint16_t i = 0; i < nbits; i++) {
        if (data & (1ULL << i)) {
            // Bit '1': mark 1200us, space 600us
            digitalWrite(pin, HIGH);
            delayMicroseconds(1200);
            digitalWrite(pin, LOW);
            delayMicroseconds(600);
        } else {
            // Bit '0': mark 600us, space 600us
            digitalWrite(pin, HIGH);
            delayMicroseconds(600);
            digitalWrite(pin, LOW);
            delayMicroseconds(600);
        }
    }
    digitalWrite(pin, LOW);
}

// =============================================================================
// OPTICAL LOOPBACK ENGINE: TV DISPLAY CHANGES ONLY ON VS1838B HEX DECODE
// =============================================================================
// The OLED TV display updates ONLY when the VS1838B IR receiver (GPIO 14) actually
// decodes the transmitted Sony 12-bit code (verified hardware loopback).
// =============================================================================

static uint64_t tvTxPendingCode = 0;
static unsigned long tvTxPendingSince = 0;
static bool tvTxPending = false;

bool sendTvIrCode(uint64_t code, uint16_t bits) {
    Serial.printf("[TV IR Blaster] Blasting Sony %d-bit code 0x%03llX on GPIO %d (Target: VS1838B on GPIO %d)...\n",
                  bits, (unsigned long long)code, PIN_IR_TX_TV, PIN_IR_RECEIVER);

    // Flush any stale decode results
    while (irrecv.decode(&results)) {
        irrecv.resume();
    }

    // Record pending code and timestamp for optical loopback verification
    tvTxPendingCode = code;
    tvTxPendingSince = millis();
    tvTxPending = true;

    // Transmit on GPIO 15 only, keeping receiver ENABLED so VS1838B hears the burst
    irsendTV.sendSony(code, bits, 2);

    Serial.printf("[TV IR Blaster] Sent 0x%03llX on GPIO 15. Waiting for VS1838B echo (Display NOT changed yet)...\n",
                  (unsigned long long)code);
    return true;
}

void handleTvCommand(const char* applianceId, JsonDocument& doc) {
    const char* btn = doc["buttonName"] | doc["button"] | "";
    String bUpper = String(btn);
    bUpper.toUpperCase();

    // =========================================================================
    // 1. CHANNEL SELECTION / CHANNEL STEPPING
    // =========================================================================
    if (doc.containsKey("channel") || bUpper.indexOf("CHANNEL") != -1 || bUpper.indexOf("CH") != -1 ||
        bUpper == "1" || bUpper == "2" || bUpper == "3" || bUpper == "4" || bUpper == "5") {
        int targetCh = tvChannel;
        if (doc.containsKey("channel")) {
            targetCh = doc["channel"].as<int>();
        } else if (bUpper.indexOf("CH +") != -1 || bUpper.indexOf("CHANNEL +") != -1 || bUpper == "CH_UP") {
            targetCh = (tvChannel % 5) + 1;
        } else if (bUpper.indexOf("CH -") != -1 || bUpper.indexOf("CHANNEL -") != -1 || bUpper == "CH_DOWN") {
            targetCh = (tvChannel == 1) ? 5 : (tvChannel - 1);
        } else if (bUpper.indexOf("1") != -1) { targetCh = 1; }
        else if (bUpper.indexOf("2") != -1) { targetCh = 2; }
        else if (bUpper.indexOf("3") != -1) { targetCh = 3; }
        else if (bUpper.indexOf("4") != -1) { targetCh = 4; }
        else if (bUpper.indexOf("5") != -1) { targetCh = 5; }

        targetCh = constrain(targetCh, 1, 5);

        uint64_t code = 0x010;
        if (targetCh == 1) code = 0x010;
        else if (targetCh == 2) code = 0x810;
        else if (targetCh == 3) code = 0x410;
        else if (targetCh == 4) code = 0xC10;
        else if (targetCh == 5) code = 0x210;

        // Transmit only. Channel/display change when the receiver decodes this code.
        sendTvIrCode(code, 12);
        return;
    }

    // =========================================================================
    // 2. VOLUME CONTROLS (UP / DOWN)
    // =========================================================================
    if (doc.containsKey("volume") || bUpper.indexOf("VOL") != -1) {
        int reqVol = tvVolume;
        uint64_t code = 0x490;
        if (doc.containsKey("volume")) {
            reqVol = doc["volume"].as<int>();
            code = (reqVol >= tvVolume) ? 0x490 : 0xC90;
        } else if (bUpper.indexOf("VOL +") != -1 || bUpper.indexOf("VOLUME UP") != -1 || bUpper == "VOL_UP") {
            reqVol = min(100, tvVolume + 5);
            code = 0x490;
        } else if (bUpper.indexOf("VOL -") != -1 || bUpper.indexOf("VOLUME DOWN") != -1 || bUpper == "VOL_DOWN") {
            reqVol = max(0, tvVolume - 5);
            code = 0xC90;
        }

        (void)reqVol;
        sendTvIrCode(code, 12);   // display changes only when receiver decodes it
        return;
    }

    // =========================================================================
    // 3. MUTE TOGGLE
    // =========================================================================
    if (doc.containsKey("isMuted") || bUpper.indexOf("MUTE") != -1) {
        sendTvIrCode(0x290, 12);  // display changes only when receiver decodes it
        return;
    }

    // =========================================================================
    // 4. IR POWER BUTTON (REMOTE WAND)
    // =========================================================================
    if (bUpper == "POWER" || bUpper.indexOf("POWER") != -1) {
        sendTvIrCode(0xA90, 12);  // power toggles only when receiver decodes it
        return;
    }

    // =========================================================================
    // 5. INPUT SOURCE SWITCH
    // =========================================================================
    if (doc.containsKey("source")) {
        tvSource = doc["source"].as<String>();
        tvPower = true;
        showTvCommandOnOled(tvSource, true);
        publishTvState("Input: " + tvSource);
        return;
    }

    // =========================================================================
    // 6. MAINS ELECTRICAL CURRENT (TURN ON CURRENT / PUSH BUTTON)
    // =========================================================================
    if (doc.containsKey("power")) {
        tvPower = doc["power"].as<bool>();
        tvLastAction = tvPower ? "POWER ON" : "POWER OFF";
        showTvCommandOnOled(tvLastAction, true);
        Serial.printf("[Mains Current] TV Circuit Current: %s\n", tvPower ? "LIVE (ON)" : "CUT (OFF)");
        publishTvState(tvLastAction);
        return;
    }
}

/*
 * NOTE (Dynamic AC IR Control via IRac):
 * AC frames are synthesized dynamically using IRremoteESP8266's IRac abstraction.
 * Commands (power, temperature 16-30°C, mode, fan) dynamically generate complete multi-byte
 * protocol frames with vendor-specific checksums based on the learned protocol in NVS
 * (defaulting to DAIKIN176).
 */
void handleAcCommand(const char* applianceId, JsonDocument& doc) {
    bool hasPower = doc.containsKey("power");
    bool hasTemp = doc.containsKey("temperature") || doc.containsKey("temp") ||
                   doc.containsKey("targetTemp") || doc.containsKey("targetTemperature");
    bool hasMode = doc.containsKey("mode");
    bool hasFan = doc.containsKey("fan") || doc.containsKey("fanSpeed");
    bool hasSwing = doc.containsKey("swing");

    // Only change acPower when the key is present; if a command contains neither power, temperature, mode nor fan, ignore it and log "[AC] no state change"
    if (!hasPower && !hasTemp && !hasMode && !hasFan && !hasSwing) {
        Serial.println("[AC] no state change");
        return;
    }

    if (hasPower) {
        acPower = doc["power"].as<bool>();
        acState.power = acPower;
    }
    if (hasTemp) {
        if (doc.containsKey("temperature")) {
            acTargetTemp = constrain(doc["temperature"].as<int>(), 16, 30);
        } else if (doc.containsKey("temp")) {
            acTargetTemp = constrain(doc["temp"].as<int>(), 16, 30);
        } else if (doc.containsKey("targetTemp")) {
            acTargetTemp = constrain(doc["targetTemp"].as<int>(), 16, 30);
        } else if (doc.containsKey("targetTemperature")) {
            acTargetTemp = constrain(doc["targetTemperature"].as<int>(), 16, 30);
        }
        acState.degrees = (float)acTargetTemp;
    }

    if (hasMode) {
        const char* mStr = doc["mode"] | "cool";
        acState.mode = IRac::strToOpmode(mStr, stdAc::opmode_t::kCool);
    }
    if (hasFan) {
        const char* fStr = doc["fan"] | doc["fanSpeed"] | "auto";
        acState.fan = IRac::strToFanspeed(fStr, stdAc::fanspeed_t::kAuto);
    }
    if (hasSwing) {
        bool sw = doc["swing"].as<bool>();
        acState.swingv = sw ? stdAc::swingv_t::kAuto : stdAc::swingv_t::kOff;
    }

    digitalWrite(PIN_AC_LED, acPower ? HIGH : LOW);

    bool sent = false;
    const char* acStateHex = doc["acState"] | "";
    const char* protocolStr = doc["protocol"] | "";

    // 1. If an explicit learned AC state was provided with the command:
    if (strlen(acStateHex) > 0 && strlen(protocolStr) > 0) {
        decode_type_t decodeType = strToDecodeType(protocolStr);
        if (hasACState(decodeType)) {
            uint8_t stateBytes[kStateSizeMax];
            size_t nbytes = hexStringToBytes(acStateHex, stateBytes, sizeof(stateBytes));
            if (nbytes > 0) {
                sent = sendAcStateFrame(decodeType, stateBytes, nbytes, acPower, acTargetTemp);
            }
        }
    }

    // 2. Default dynamic synthesis via IRac
    if (!sent) {
        sent = blastAcStateIR();
    }

    StaticJsonDocument<256> stateDoc;
    stateDoc["power"] = acPower;
    stateDoc["temperature"] = acTargetTemp;
    stateDoc["targetTemperature"] = acTargetTemp;
    String modeStr = IRac::opmodeToString(acState.mode);
    modeStr.toLowerCase();
    String fanStr = IRac::fanspeedToString(acState.fan);
    fanStr.toLowerCase();
    stateDoc["mode"] = modeStr;
    stateDoc["fanSpeed"] = fanStr;
    stateDoc["swing"] = (acState.swingv != stdAc::swingv_t::kOff);
    stateDoc["irEncodesTemperature"] = true;
    stateDoc["irTransmitted"] = sent;
    stateDoc["status"] = sent ? "sent" : "failed";
    char topic[128];
    snprintf(topic, sizeof(topic), "smarthome/%s/ac/%s/state", DEVICE_ID, applianceId);
    publishMqttMessage(topic, stateDoc);
}

// -----------------------------------------------------------------------------
// Infrared Subsystem (Receiver, Blaster & Code Learning)
// -----------------------------------------------------------------------------

void printRawData() {
    Serial.println("Raw timing data:");
    for (uint16_t i = 0; i < savedRawLength; i++) {
        Serial.print(savedRaw[i]);
        if (i < savedRawLength - 1) {
            Serial.print(", ");
        }
        if ((i + 1) % 10 == 0) {
            Serial.println();
        }
    }
    Serial.println();
}

void initDefaultIrSignal() {
    savedProtocol = DAIKIN176;
    savedHex = 0x111E00041817DA11ULL;
    savedBits = 176;
    savedRawLength = sizeof(defaultDaikinRaw) / sizeof(defaultDaikinRaw[0]);
    if (savedRawLength > CAPTURE_BUFFER_SIZE) savedRawLength = CAPTURE_BUFFER_SIZE;
    for (uint16_t i = 0; i < savedRawLength; i++) {
        savedRaw[i] = pgm_read_word(&defaultDaikinRaw[i]);
    }
    signalSaved = true;

    lastCapturedProtocol = "DAIKIN176";
    lastCapturedBits = 176;
    lastCapturedCode = "0x111E00041817DA11";
    lastRawTimingsCount = savedRawLength > 700 ? 700 : savedRawLength;
    for (uint16_t i = 0; i < lastRawTimingsCount; i++) {
        lastRawTimings[i] = savedRaw[i];
    }
    Serial.printf("[IR] Pre-loaded default DAIKIN176 signal (%d raw timings) into ESP32 RAM.\n", savedRawLength);
}

void transmitSavedSignal() {
    if (!signalSaved || savedRawLength == 0) {
        Serial.println("No IR signal saved yet.");
        return;
    }

    Serial.println();
    Serial.println("========== TRANSMITTING ==========");
    Serial.print("Protocol : ");
    Serial.println(typeToString(savedProtocol));
    Serial.print("HEX      : 0x");
    serialPrintUint64(savedHex, HEX);
    Serial.println();
    Serial.print("Bits     : ");
    Serial.println(savedBits);

    irrecv.disableIRIn();
    unsigned long txStart = millis();

    switch (savedProtocol) {
        case NEC:
            irsendAC.sendNEC(savedHex, savedBits);
            break;
        case SAMSUNG:
            irsendAC.sendSAMSUNG(savedHex, savedBits);
            break;
        case SONY:
            irsendAC.sendSony(savedHex, savedBits);
            break;
        case RC5:
            irsendAC.sendRC5(savedHex, savedBits);
            break;
        case RC6:
            irsendAC.sendRC6(savedHex, savedBits);
            break;
        default:
            if (hasACState(savedProtocol) && lastCapturedAcState.length() > 0) {
                uint8_t stateBytes[kStateSizeMax];
                size_t nbytes = hexStringToBytes(lastCapturedAcState.c_str(), stateBytes, sizeof(stateBytes));
                if (nbytes > 0) {
                    sendAcStateFrame(savedProtocol, stateBytes, nbytes, acPower, acTargetTemp);
                    break;
                }
            }
            irsendAC.sendRaw(savedRaw, savedRawLength, 38);
            break;
    }

    delay(50);
    irrecv.enableIRIn();
    unsigned long txDuration = millis() - txStart;

    Serial.printf("[IR TX] sent %s bits=%d (duration=%lums) via GPIO %d\n",
                  typeToString(savedProtocol).c_str(), savedBits, txDuration, PIN_IR_TX_AC);
    Serial.printf("Signal transmitted via AC IR Blaster (GPIO %d).\n", PIN_IR_TX_AC);
    Serial.println("=================================");
    Serial.println();
}

void startIrLearningMode(const char* requestId, const char* applianceId, const char* buttonName, const char* buttonType) {
    strncpy(activeRequestId, requestId, sizeof(activeRequestId) - 1);
    strncpy(activeApplianceId, applianceId, sizeof(activeApplianceId) - 1);
    strncpy(activeButtonName, buttonName, sizeof(activeButtonName) - 1);
    strncpy(activeButtonType, buttonType, sizeof(activeButtonType) - 1);

    hasNewIrCode = false;
    isLearningActive = true;
    learningTimeout = millis() + 15000;

    irrecv.resume();
    Serial.printf("[IR] Learning mode activated for button '%s' (timeout: 15s)\n", buttonName);
}

void sendIrCommand(JsonDocument& doc) {
    const char* protocolStr = doc["protocol"] | "";
    int bits = doc["bits"] | 0;
    const char* hexData = doc["data"] | "";
    const char* reqId = doc["requestId"] | "";
    const char* applianceId = doc["applianceId"] | "";
    const char* buttonName = doc["buttonName"] | doc["button"] | "";
    const char* acStateHex = doc["acState"] | "";

    bool isTv = (strcmp(applianceId, "tv-001") == 0 || strcasecmp(protocolStr, "Sony") == 0);

    Serial.printf("[IR Blaster] Request for '%s': Protocol=%s, Bits=%d, Data=%s, ACState=%s (Target: %s)\n",
                  applianceId, protocolStr, bits, hexData, (strlen(acStateHex) > 0 ? "YES" : "NO"),
                  isTv ? "TV (Dedicated TX + Optical Loopback)" : "AC (Real Unit)");

    bool sent = false;

    if (isTv) {
        // --- DEDICATED TV IR TRANSMITTER (PIN_IR_TX_TV, GPIO 15) ---
        uint64_t code = strtoull(hexData, NULL, 0);
        if (bits <= 0) bits = 12;
        sendTvIrCode(code, bits);
        sent = true;
        // No direct state/display update here: loopIRHandler() updates TV channel,
        // volume and OLED only after the VS1838B receives the hex code.
    } else {
        // --- DEDICATED AC IR TRANSMITTER (PIN_IR_TX_AC, GPIO 19) ---
        irrecv.disableIRIn();
        unsigned long txStart = millis();

        // Determine requested power if present in the payload
        const char* actionStr = doc["action"] | "";
        bool hasPowerSpecified = false;
        bool targetPower = true;

        if (doc.containsKey("power")) {
            hasPowerSpecified = true;
            targetPower = doc["power"].as<bool>();
        } else if (strlen(actionStr) > 0) {
            if (strcasecmp(actionStr, "off") == 0) {
                hasPowerSpecified = true;
                targetPower = false;
            } else if (strcasecmp(actionStr, "on") == 0) {
                hasPowerSpecified = true;
                targetPower = true;
            }
        } else if (strcasecmp(buttonName, "Power Off") == 0 || strcasecmp(buttonName, "Turn Off") == 0 || strcasecmp(buttonName, "Off") == 0) {
            hasPowerSpecified = true;
            targetPower = false;
        } else if (strcasecmp(buttonName, "Power On") == 0 || strcasecmp(buttonName, "Turn On") == 0 || strcasecmp(buttonName, "On") == 0) {
            hasPowerSpecified = true;
            targetPower = true;
        }

        int targetTemp = -1;
        if (doc.containsKey("temperature")) targetTemp = doc["temperature"].as<int>();
        else if (doc.containsKey("temp")) targetTemp = doc["temp"].as<int>();
        else if (doc.containsKey("targetTemperature")) targetTemp = doc["targetTemperature"].as<int>();

        // 1. Decoded State Protocol Path (for AC multi-byte frames)
        if (strlen(acStateHex) > 0 && strlen(protocolStr) > 0) {
            decode_type_t decodeType = strToDecodeType(protocolStr);
            uint8_t stateBytes[kStateSizeMax];
            size_t nbytes = hexStringToBytes(acStateHex, stateBytes, sizeof(stateBytes));
            if (nbytes > 0) {
                if (hasACState(decodeType)) {
                    bool powerToSend = hasPowerSpecified ? targetPower : (strcasecmp(buttonName, "Power") == 0 ? !acPower : acPower);
                    sent = sendAcStateFrame(decodeType, stateBytes, nbytes, powerToSend, targetTemp);
                    unsigned long txDuration = millis() - txStart;
                    Serial.printf("[IR TX] sent AC state %s bits=%d bytes=%d (duration=%lums, success=%d)\n",
                                  protocolStr, bits > 0 ? bits : (int)(nbytes * 8), (int)nbytes, txDuration, sent);
                } else {
                    sent = irsendAC.send(decodeType, stateBytes, (uint16_t)nbytes);
                    unsigned long txDuration = millis() - txStart;
                    Serial.printf("[IR TX] sent %s bits=%d bytes=%d (duration=%lums, success=%d)\n",
                                  protocolStr, bits > 0 ? bits : (int)(nbytes * 8), (int)nbytes, txDuration, sent);
                }
            }
        }

        // 2. Simple Protocol Path (NEC, Samsung, Sony, RC5, RC6)
        if (!sent && strlen(protocolStr) > 0) {
            decode_type_t decodeType = strToDecodeType(protocolStr);
            uint64_t code = strtoull(hexData, NULL, 0);
            if (bits <= 0) bits = 32;

            switch (decodeType) {
                case NEC:
                    irsendAC.sendNEC(code, bits);
                    sent = true;
                    break;
                case SAMSUNG:
                    irsendAC.sendSAMSUNG(code, bits);
                    sent = true;
                    break;
                case SONY:
                    irsendAC.sendSony(code, bits);
                    sent = true;
                    break;
                case RC5:
                    irsendAC.sendRC5(code, bits);
                    sent = true;
                    break;
                case RC6:
                    irsendAC.sendRC6(code, bits);
                    sent = true;
                    break;
                default:
                    break;
            }
            if (sent) {
                unsigned long txDuration = millis() - txStart;
                Serial.printf("[IR TX] sent %s bits=%d code=0x%llX (duration=%lums)\n",
                              protocolStr, bits, (unsigned long long)code, txDuration);
            }
        }

        // 3. Raw Timings Path (with index-0 fix)
        if (!sent && doc.containsKey("rawTimings") && doc["rawTimings"].is<JsonArray>()) {
            JsonArray arr = doc["rawTimings"].as<JsonArray>();
            size_t n = arr.size();
            if (n > CAPTURE_BUFFER_SIZE) n = CAPTURE_BUFFER_SIZE;
            if (n > 0) {
                uint16_t timings[CAPTURE_BUFFER_SIZE];
                for (size_t i = 0; i < n; i++) {
                    timings[i] = arr[i].as<uint16_t>();
                }
                irsendAC.sendRaw(timings, n, 38);
                unsigned long txDuration = millis() - txStart;
                Serial.printf("[IR TX] sent RAW timings=%d (duration=%lums) via GPIO %d\n",
                              (int)n, txDuration, PIN_IR_TX_AC);
                sent = true;
            }
        }

        // 4. Fallback to saved RAM signal
        if (!sent && signalSaved && savedRawLength > 0) {
            if (hasACState(savedProtocol) && lastCapturedAcState.length() > 0) {
                uint8_t stateBytes[kStateSizeMax];
                size_t nbytes = hexStringToBytes(lastCapturedAcState.c_str(), stateBytes, sizeof(stateBytes));
                if (nbytes > 0) {
                    bool powerToSend = hasPowerSpecified ? targetPower : !acPower;
                    sent = sendAcStateFrame(savedProtocol, stateBytes, nbytes, powerToSend, targetTemp);
                }
            }
            if (!sent) {
                irsendAC.sendRaw(savedRaw, savedRawLength, 38);
                unsigned long txDuration = millis() - txStart;
                Serial.printf("[IR TX] sent fallback RAW timings=%d (duration=%lums) via GPIO %d\n",
                              savedRawLength, txDuration, PIN_IR_TX_AC);
                sent = true;
            }
        }

        delay(50);
        irrecv.enableIRIn();
    }

    StaticJsonDocument<256> ackDoc;
    ackDoc["requestId"] = reqId;
    ackDoc["success"] = sent;
    ackDoc["status"] = sent ? "transmitted" : "failed";

    publishMqttMessage(TOPIC_IR_SEND_RES, ackDoc);
}

void loopIRHandler() {
    // ==========================================
    // RECEIVE IR SIGNAL (Continuous listening)
    // ==========================================
    if (irrecv.decode(&results)) {
        // Reject stray electrical/EMI noise or short ambient light glitches on the IR receiver pin
        if (results.overflow || results.rawlen < 8) {
            irrecv.resume();
            return;
        }

        // When NOT explicitly in IR learning mode, execute TV controls & channel switching
        if (!isLearningActive) {
            if (results.decode_type != UNKNOWN && results.bits > 0) {
                uint64_t code = results.value;

                // Debounce rapid repeats of the same code within 300ms
                static unsigned long lastTvIrTime = 0;
                static uint64_t lastTvIrCode = 0;
                if (millis() - lastTvIrTime < 300 && code == lastTvIrCode) {
                    irrecv.resume();
                    return;
                }

                savedHex = results.value;
                savedBits = results.bits;
                savedProtocol = results.decode_type;
                if (results.rawlen > 1) {
                    uint16_t actualLen = results.rawlen - 1;
                    savedRawLength = actualLen > CAPTURE_BUFFER_SIZE ? CAPTURE_BUFFER_SIZE : actualLen;
                    for (uint16_t i = 0; i < savedRawLength; i++) {
                        savedRaw[i] = results.rawbuf[i + 1] * kRawTick;
                    }
                    signalSaved = true;
                }

                // Check against TV remote hex codes (Sony 12-bit standard)
                bool tvStateChanged = false;
                String cmdLabel = "";

                if (code == 0x010) {
                    tvChannel = 1; triggerChannelOsd(1); tvStateChanged = true; cmdLabel = "CH 1 (RoboEyes)";
                } else if (code == 0x810) {
                    tvChannel = 2; triggerChannelOsd(2); tvStateChanged = true; cmdLabel = "CH 2 (Rathidama)";
                } else if (code == 0x410) {
                    tvChannel = 3; triggerChannelOsd(3); tvStateChanged = true; cmdLabel = "CH 3 (Edith HUD)";
                } else if (code == 0xC10) {
                    tvChannel = 4; triggerChannelOsd(4); tvStateChanged = true; cmdLabel = "CH 4 (Reactor HUD)";
                } else if (code == 0x210) {
                    tvChannel = 5; triggerChannelOsd(5); tvStateChanged = true; cmdLabel = "CH 5 (Helmet Open)";
                } else if (code == 0x090) {
                    tvChannel = (tvChannel % 5) + 1; triggerChannelOsd(tvChannel); tvStateChanged = true; cmdLabel = "CH UP";
                } else if (code == 0x890) {
                    tvChannel = (tvChannel == 1) ? 5 : (tvChannel - 1); triggerChannelOsd(tvChannel); tvStateChanged = true; cmdLabel = "CH DOWN";
                } else if (code == 0x490) {
                    tvVolume = min(100, tvVolume + 5); tvMuted = false; triggerVolumeOsd(tvVolume, tvMuted); tvStateChanged = true; cmdLabel = "VOL +";
                } else if (code == 0xC90) {
                    tvVolume = max(0, tvVolume - 5); tvMuted = false; triggerVolumeOsd(tvVolume, tvMuted); tvStateChanged = true; cmdLabel = "VOL -";
                } else if (code == 0x290) {
                    tvMuted = !tvMuted; triggerVolumeOsd(tvVolume, tvMuted); tvStateChanged = true; cmdLabel = tvMuted ? "MUTE" : "UNMUTE";
                } else if (code == 0xA90) {
                    toggleTvPower();
                    tvStateChanged = true;
                    cmdLabel = tvPower ? "POWER ON" : "POWER OFF";
                }

                if (tvStateChanged) {
                    lastTvIrTime = millis();
                    lastTvIrCode = code;
                    if (tvTxPending && code == tvTxPendingCode) tvTxPending = false;

                    if (code != 0xA90) {          // any non-power command wakes the TV
                        tvPower = true;
                        showTvCommandOnOled(cmdLabel, true);
                    }

                    Serial.printf("[OPTICAL IR VERIFIED] Remote signal received on GPIO %d: %s 0x%llX (%s)\n",
                                  PIN_IR_RECEIVER, typeToString(results.decode_type).c_str(), (unsigned long long)code, cmdLabel.c_str());

                    if (tvPower && code != 0xA90) {
                        StaticJsonDocument<256> stateDoc;
                        stateDoc["power"] = tvPower;
                        stateDoc["volume"] = tvVolume;
                        stateDoc["isMuted"] = tvMuted;
                        stateDoc["channel"] = tvChannel;
                        stateDoc["source"] = tvSource;
                        stateDoc["lastCommand"] = "IR Verified: " + cmdLabel;
                        char topic[128];
                        snprintf(topic, sizeof(topic), "smarthome/%s/tv/tv-001/state", DEVICE_ID);
                        publishMqttMessage(topic, stateDoc);
                    }
                }
            }
            irrecv.resume();
            return;
        }

        Serial.println();
        Serial.println("========== IR RECEIVED (LEARNING MODE) ==========");
        Serial.print("Protocol : ");
        Serial.println(typeToString(results.decode_type));
        Serial.print("HEX      : 0x");
        serialPrintUint64(results.value, HEX);
        Serial.println();
        Serial.print("Bits     : ");
        Serial.println(results.bits);
        Serial.print("Raw length : ");
        Serial.println(results.rawlen);

        // ==========================================
        // SAVE HEX / PROTOCOL
        // ==========================================
        savedHex = results.value;
        savedBits = results.bits;
        savedProtocol = results.decode_type;

        bool isAcProtocol = hasACState(results.decode_type);
        uint16_t nbytes = results.bits / 8;
        String acStateHex = "";

        if (isAcProtocol && nbytes > 0) {
            char byteBuf[3];
            for (uint16_t i = 0; i < nbytes; i++) {
                snprintf(byteBuf, sizeof(byteBuf), "%02X", results.state[i]);
                acStateHex += byteBuf;
            }
            lastCapturedAcState = acStateHex;
            lastCapturedStateBytes = nbytes;
            saveAcConfigToNVS(results.decode_type, -1);
            Serial.printf("[IR Learn] Decoded AC State: Protocol=%s, Bits=%d, Bytes=%d, Hex=%s\n",
                          typeToString(results.decode_type).c_str(), results.bits, nbytes, acStateHex.c_str());
        } else {
            lastCapturedAcState = "";
            lastCapturedStateBytes = 0;
        }

        bool isAcAppliance = (strstr(activeApplianceId, "ac") != NULL || strstr(activeButtonName, "ac") != NULL || strstr(activeButtonName, "AC") != NULL);
        if (isAcAppliance && results.decode_type == UNKNOWN) {
            Serial.println("[IR Error] UNKNOWN protocol detected for AC appliance! Send a clean full-press, move remote 5-10 cm from the receiver.");
        }

        // ==========================================
        // SAVE RAW TIMING (Skip rawbuf[0] which is the pre-transmission gap)
        // sendRaw() requires the array to start directly with the first MARK pulse (rawbuf[1]).
        // ==========================================
        if (results.rawlen > 1) {
            uint16_t actualLen = results.rawlen - 1;
            savedRawLength = actualLen > CAPTURE_BUFFER_SIZE ? CAPTURE_BUFFER_SIZE : actualLen;
            for (uint16_t i = 0; i < savedRawLength; i++) {
                savedRaw[i] = results.rawbuf[i + 1] * kRawTick;
            }
            signalSaved = true;
        } else {
            savedRawLength = 0;
            signalSaved = false;
        }

        Serial.println();
        Serial.println("Signal saved in ESP32 RAM.");
        Serial.println();

        printRawData();

        Serial.println();
        Serial.println("Type T to transmit this signal.");
        Serial.println("================================");
        Serial.println();

        // Synchronize state for Web Dashboard / REST / MQTT ONLY in active learning mode
        isLearningActive = false;
        currentCaptureId++;
        hasNewIrCode = true;
        lastCapturedProtocol = typeToString(results.decode_type);
        lastCapturedBits = results.bits;

        char hexBuf[32];
        snprintf(hexBuf, sizeof(hexBuf), "0x%llX", (unsigned long long)savedHex);
        lastCapturedCode = String(hexBuf);

        lastRawTimingsCount = savedRawLength > 700 ? 700 : savedRawLength;
        for (uint16_t i = 0; i < lastRawTimingsCount; i++) {
            lastRawTimings[i] = savedRaw[i];
        }

        Serial.printf("[IR] Code captured in learning mode: button='%s' protocol='%s' bits=%d\n",
                      activeButtonName, lastCapturedProtocol.c_str(), lastCapturedBits);

        DynamicJsonDocument resultDoc(4096);
        resultDoc["requestId"] = activeRequestId;
        resultDoc["applianceId"] = activeApplianceId;
        resultDoc["buttonName"] = activeButtonName;
        resultDoc["buttonType"] = activeButtonType;
        resultDoc["protocol"] = lastCapturedProtocol;
        resultDoc["bits"] = lastCapturedBits;
        resultDoc["data"] = lastCapturedCode;
        resultDoc["captureId"] = currentCaptureId;
        resultDoc["success"] = true;

        if (isAcProtocol && acStateHex.length() > 0) {
            resultDoc["acState"] = acStateHex;
            resultDoc["stateBytes"] = nbytes;
        } else {
            JsonArray rawArr = resultDoc.createNestedArray("rawTimings");
            for (uint16_t i = 0; i < lastRawTimingsCount; i++) {
                rawArr.add(lastRawTimings[i]);
            }
        }

        publishMqttMessage(TOPIC_IR_LEARN_RES, resultDoc);

        irrecv.resume();
    }

    if (isLearningActive && millis() > learningTimeout) {
        isLearningActive = false;
        Serial.println("[IR] Learning operation timed out (15s)");

        StaticJsonDocument<256> timeoutDoc;
        timeoutDoc["requestId"] = activeRequestId;
        timeoutDoc["applianceId"] = activeApplianceId;
        timeoutDoc["buttonName"] = activeButtonName;
        timeoutDoc["success"] = false;
        timeoutDoc["error"] = "IR learning timed out after 15 seconds";

        publishMqttMessage(TOPIC_IR_LEARN_RES, timeoutDoc);
    }
}

void processSerialCommands() {
    if (Serial.available()) {
        char command = Serial.read();

        // ==========================================
        // TRANSMIT
        // ==========================================
        if (command == 'T' || command == 't') {
            transmitSavedSignal();
        }

        // ==========================================
        // PRINT SAVED SIGNAL
        // ==========================================
        if (command == 'P' || command == 'p') {
            if (!signalSaved) {
                Serial.println("No signal saved yet.");
                return;
            }

            Serial.println();
            Serial.println("========== SAVED SIGNAL ==========");
            Serial.print("Protocol : ");
            Serial.println(typeToString(savedProtocol));
            Serial.print("HEX      : 0x");
            serialPrintUint64(savedHex, HEX);
            Serial.println();
            Serial.print("Bits     : ");
            Serial.println(savedBits);
            Serial.print("Raw length : ");
            Serial.println(savedRawLength);
            Serial.println();

            printRawData();

            Serial.println();
            Serial.println("==================================");
            Serial.println();
        }
    }
}

// -----------------------------------------------------------------------------
// MQTT Message Dispatch & Network Resilience
// -----------------------------------------------------------------------------

void publishMqttMessage(const char* topic, JsonDocument& doc) {
    if (!client.connected()) return;

    String buffer;
    serializeJson(doc, buffer);
    bool pubOk = client.publish(topic, (const uint8_t*)buffer.c_str(), buffer.length(), false);
    if (!pubOk) {
        Serial.printf("[MQTT Error] Publish failed on %s (len=%d, bufferLimit=%d)\n",
                      topic, (int)buffer.length(), (int)client.getBufferSize());
    }
    client.loop(); // Flush TCP packet out to broker immediately for instant UI feedback
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
    const char* expectedPrefix = "smarthome/" DEVICE_ID "/";
    if (strncmp(topic, expectedPrefix, strlen(expectedPrefix)) != 0) {
        return; // Ignore any MQTT message whose topic does not start with "smarthome/<DEVICE_ID>/"
    }

    const unsigned int MAX_MQTT_PAYLOAD = 4096;
    if (length >= MAX_MQTT_PAYLOAD) {
        Serial.printf("[MQTT] payload too large (%u bytes)\n", length);
        return;
    }

    static char message[MAX_MQTT_PAYLOAD];
    memcpy(message, payload, length);
    message[length] = '\0';

    String topicStr = String(topic);
    if (topicStr.indexOf("/sensors/") != -1 || topicStr.endsWith("/status") || topicStr.endsWith("/result")) {
        return; // Filter self-echoed telemetry
    }

    Serial.printf("[MQTT RX] %s: %s\n", topic, message);

    DynamicJsonDocument doc(MAX_MQTT_PAYLOAD);
    DeserializationError error = deserializeJson(doc, message);
    if (error) {
        Serial.printf("[MQTT] JSON parse error: %s\n", error.c_str());
        return;
    }

    if (topicStr.endsWith("/ir/learn/request")) {
        startIrLearningMode(doc["requestId"] | "req-001",
                            doc["applianceId"] | "ac-001",
                            doc["buttonName"] | "Power",
                            doc["buttonType"] | "custom");
        return;
    }

    if (topicStr.endsWith("/ir/send/request")) {
        sendIrCommand(doc);
        return;
    }

    if (topicStr.indexOf("/light/") != -1 && topicStr.endsWith("/command")) {
        handleLightCommand(doc["applianceId"] | "light-001", doc);
        return;
    }

    if (topicStr.indexOf("/fan/") != -1 && topicStr.endsWith("/command")) {
        handleFanCommand(doc["applianceId"] | "fan-001", doc);
        return;
    }

    if ((topicStr.indexOf("/washing-machine/") != -1 || topicStr.indexOf("/washing_machine/") != -1) && topicStr.endsWith("/command")) {
        handleWasherCommand(doc["applianceId"] | "washer-001", doc);
        return;
    }

    if (topicStr.indexOf("/tv/") != -1 && topicStr.endsWith("/command")) {
        handleTvCommand(doc["applianceId"] | "tv-001", doc);
        return;
    }

    if (topicStr.indexOf("/ac/") != -1 && topicStr.endsWith("/command")) {
        handleAcCommand(doc["applianceId"] | "ac-001", doc);
        return;
    }
}

void publishAllStates() {
    char topic[128];
    StaticJsonDocument<256> lightDoc;
    lightDoc["power"] = lightPower;
    lightDoc["brightness"] = lightBrightness;
    snprintf(topic, sizeof(topic), "smarthome/%s/light/light-003/state", DEVICE_ID);
    publishMqttMessage(topic, lightDoc);

    StaticJsonDocument<256> nightDoc;
    nightDoc["power"] = nightLampPower;
    nightDoc["brightness"] = nightLampBrightness;
    snprintf(topic, sizeof(topic), "smarthome/%s/light/light-002/state", DEVICE_ID);
    publishMqttMessage(topic, nightDoc);

    StaticJsonDocument<256> fanDoc;
    fanDoc["power"] = fanPower;
    fanDoc["speed"] = fanSpeed;
    fanDoc["direction"] = fanForward ? "forward" : "reverse";
    snprintf(topic, sizeof(topic), "smarthome/%s/fan/fan-001/state", DEVICE_ID);
    publishMqttMessage(topic, fanDoc);

    StaticJsonDocument<256> acDoc;
    acDoc["power"] = acPower;
    acDoc["temperature"] = acTargetTemp;
    snprintf(topic, sizeof(topic), "smarthome/%s/ac/ac-001/state", DEVICE_ID);
    publishMqttMessage(topic, acDoc);

    StaticJsonDocument<256> tvDoc;
    tvDoc["power"] = tvPower;
    tvDoc["volume"] = tvVolume;
    tvDoc["source"] = tvSource;
    snprintf(topic, sizeof(topic), "smarthome/%s/tv/tv-001/state", DEVICE_ID);
    publishMqttMessage(topic, tvDoc);

    Serial.println("[Node 1 MQTT] Published all appliance initial states to MQTT broker.");
}

static bool reconnectMQTT() {
    if (WiFi.status() != WL_CONNECTED) {
        return false;
    }

    const char* targetBroker = currentMqttBroker.c_str();
    client.setServer(targetBroker, currentMqttPort);

    Serial.printf("[Node 1 MQTT] Connecting to %s:%d as '%s'...\n", targetBroker, currentMqttPort, DEVICE_ID);

    const char* willTopic = TOPIC_AVAILABILITY;
    const char* willMessage = "offline";
    int willQos = 1;
    bool willRetain = true;

    if (client.connect(DEVICE_ID, MQTT_USER, MQTT_PASS, willTopic, willQos, willRetain, willMessage)) {
        Serial.printf("[Node 1 MQTT] Connected to %s Successfully!\n", targetBroker);
        client.publish(TOPIC_AVAILABILITY, "online", true);

        StaticJsonDocument<256> statusDoc;
        statusDoc["status"] = "online";
        statusDoc["firmware"] = FIRMWARE_VERSION;
        statusDoc["ip"] = WiFi.localIP().toString();
        statusDoc["ap_ip"] = WiFi.softAPIP().toString();
        statusDoc["ina219"] = ina219Active;
        publishMqttMessage(TOPIC_STATUS, statusDoc);

        char subTopic[128];
        snprintf(subTopic, sizeof(subTopic), "smarthome/%s/#", DEVICE_ID);
        client.subscribe(subTopic);
        Serial.printf("[Node 1 MQTT] Subscribed to '%s'\n", subTopic);
        publishAllStates();
        return true;
    }

    Serial.printf("[Node 1 MQTT] Connect failed, rc=%d. (If rc=-2, check Windows Firewall for port 1883 or hotspot)\n", client.state());
    return false;
}

// -----------------------------------------------------------------------------
// Embedded Micro-Dashboard & Local REST API
// -----------------------------------------------------------------------------

void sendCorsHeaders() {
#ifdef ALLOWED_ORIGIN
    if (strlen(ALLOWED_ORIGIN) > 0) {
        server.sendHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
        server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        server.sendHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Device-Key");
    }
#endif
}

static const char PAGE_ROOT_HTML[] PROGMEM = R"rawhtml(
<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>EDITH Home ESP32 Direct</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:#090d16;color:#e2e8f0;margin:0;padding:16px}
h1{font-size:1.2rem;margin:0 0 4px;color:#38bdf8}
.sub{font-size:0.75rem;color:#94a3b8;margin-bottom:14px}
.card{background:#131c2e;border:1px solid #1e293b;border-radius:12px;padding:12px;margin-bottom:12px}
.row{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.title{font-weight:600;font-size:0.9rem}
button{background:#1e293b;color:#f8fafc;border:1px solid #334155;padding:8px 14px;border-radius:8px;font-size:0.8rem;cursor:pointer}
button.active{background:#0284c7;border-color:#38bdf8;font-weight:bold}
input[type=range]{width:100%;margin-top:6px;accent-color:#38bdf8}
.badge{background:#0f766e;color:#5eead4;padding:2px 8px;border-radius:6px;font-size:0.75rem;font-weight:600}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
</style></head>
<body>
<h1>EDITH Home ESP32 (Bedroom)</h1><div class="sub">Direct Local Control (Node 1)</div>
<div class="card"><div class="row"><span class="title">Bedroom Normal Light</span><button id="btnLight" onclick="toggle('light')">OFF</button></div>
<input type="range" id="rngLight" min="0" max="100" onchange="setVal('light','brightness',this.value)"></div>
<div class="card"><div class="row"><span class="title">Bedside Night Lamp</span><button id="btnNight" onclick="toggle('night_lamp')">OFF</button></div>
<input type="range" id="rngNight" min="0" max="100" onchange="setVal('night_lamp','brightness',this.value)"></div>
<div class="card"><div class="row"><span class="title">Bedroom Fan (TB6612)</span><button id="btnFan" onclick="toggle('fan')">OFF</button></div>
<input type="range" id="rngFan" min="0" max="100" onchange="setVal('fan','speed',this.value)"></div>
<div class="card"><div class="title" style="margin-bottom:8px">Quick Appliances</div>
<div class="grid"><button id="btnTv" onclick="toggle('tv')">TV: OFF</button>
<button id="btnAc" onclick="toggle('ac')">AC: OFF</button><button id="btnWasher" onclick="toggle('washer')">Washer Motor: OFF</button></div></div>
<div class="card"><div class="row" style="margin-bottom:0"><span class="title">DHT22 Bedroom</span><span class="badge" id="lblEnv">--°C | --%</span></div></div>
<script>
let state={};
const getKey=()=>new URLSearchParams(location.search).get('key')||'';
const getHeaders=()=>{const k=getKey();return k?{'X-Device-Key':k}:{};};
const sync=()=>{fetch('/api/status',{headers:getHeaders()}).then(r=>r.json()).then(s=>{state=s;
const lOn=state.light&&state.light.power;document.getElementById('btnLight').className=lOn?'active':'';document.getElementById('btnLight').innerText=lOn?'ON ('+state.light.brightness+'%)':'OFF';document.getElementById('rngLight').value=state.light.brightness||0;
const nOn=state.night_lamp&&state.night_lamp.power;document.getElementById('btnNight').className=nOn?'active':'';document.getElementById('btnNight').innerText=nOn?'ON ('+state.night_lamp.brightness+'%)':'OFF';document.getElementById('rngNight').value=(state.night_lamp&&state.night_lamp.brightness)||0;
const fOn=state.fan&&state.fan.power;document.getElementById('btnFan').className=fOn?'active':'';document.getElementById('btnFan').innerText=fOn?'ON ('+state.fan.speed+'%)':'OFF';document.getElementById('rngFan').value=state.fan.speed||0;
document.getElementById('btnTv').className=state.tv&&state.tv.power?'active':'';document.getElementById('btnTv').innerText='TV: '+(state.tv&&state.tv.power?'ON':'OFF');
document.getElementById('btnAc').className=state.ac&&state.ac.power?'active':'';document.getElementById('btnAc').innerText='AC: '+(state.ac&&state.ac.power?'ON':'OFF');
document.getElementById('btnWasher').className=state.washer&&state.washer.power?'active':'';document.getElementById('btnWasher').innerText='Washer Motor: '+(state.washer&&state.washer.power?'ON':'OFF');
if(state.sensors)document.getElementById('lblEnv').innerText=(state.sensors.temperature||'--')+'°C | '+(state.sensors.humidity||'--')+'%';}).catch(e=>{});};
const toggle=(dev)=>{const p=state[dev]?!state[dev].power:true;fetch('/api/control?device='+dev+'&power='+(p?'1':'0')+(getKey()?'&key='+encodeURIComponent(getKey()):''),{method:'POST',headers:getHeaders()}).then(sync);};
const setVal=(dev,param,val)=>{fetch('/api/control?device='+dev+'&power=1&'+param+'='+val+(getKey()?'&key='+encodeURIComponent(getKey()):''),{method:'POST',headers:getHeaders()}).then(sync);};
setInterval(sync,2000);sync();
</script></body></html>
)rawhtml";

void handleRoot() {
    sendCorsHeaders();
    if (server.hasHeader("Accept") && server.header("Accept").indexOf("application/json") != -1) {
        server.send(200, "application/json", "{\"status\":\"online\",\"device\":\"" DEVICE_ID "\",\"firmware\":\"" FIRMWARE_VERSION "\"}");
    } else {
        server.send_P(200, "text/html", PAGE_ROOT_HTML);
    }
}


void handleApiStatus() {
    sendCorsHeaders();
    if (!checkAuth()) {
        StaticJsonDocument<128> minDoc;
        minDoc["device"] = DEVICE_ID;
        minDoc["status"] = "online";
        minDoc["firmware"] = FIRMWARE_VERSION;
        String minOut;
        serializeJson(minDoc, minOut);
        server.send(200, "application/json", minOut);
        return;
    }
    StaticJsonDocument<1024> doc;
    doc["device"] = DEVICE_ID;
    doc["firmware"] = FIRMWARE_VERSION;
    doc["uptime"] = millis() / 1000;
    doc["ina219"] = ina219Active;

    JsonObject wifiObj = doc.createNestedObject("wifi");
    wifiObj["ap_ssid"] = AP_SSID;
    wifiObj["ap_ip"] = WiFi.softAPIP().toString();
    wifiObj["sta_connected"] = (WiFi.status() == WL_CONNECTED);
    wifiObj["sta_ssid"] = WiFi.status() == WL_CONNECTED ? WiFi.SSID() : "";
    wifiObj["sta_ip"] = WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "";

    JsonObject sensorsObj = doc.createNestedObject("sensors");
    if (dhtSensorValid) {
        sensorsObj["temperature"] = currentTemperature;
        sensorsObj["humidity"] = currentHumidity;
        sensorsObj["connected"] = true;
    } else {
        sensorsObj["temperature"] = nullptr;
        sensorsObj["humidity"] = nullptr;
        sensorsObj["connected"] = false;
    }

    JsonObject lightObj = doc.createNestedObject("light");
    lightObj["power"] = lightPower;
    lightObj["brightness"] = lightBrightness;

    JsonObject nightObj = doc.createNestedObject("night_lamp");
    nightObj["power"] = nightLampPower;
    nightObj["brightness"] = nightLampBrightness;

    JsonObject fanObj = doc.createNestedObject("fan");
    fanObj["power"] = fanPower;
    fanObj["speed"] = fanSpeed;
    fanObj["forward"] = fanForward;
    fanObj["direction"] = fanForward ? "forward" : "reverse";
    fanObj["pwm"] = (fanPower && fanSpeed > 0) ? map(constrain(fanSpeed, 1, 100), 1, 100, MOTOR_MIN_DUTY, MOTOR_MAX_DUTY) : 0;

    JsonObject washerObj = doc.createNestedObject("washer");
    washerObj["power"] = washerPower;
    washerObj["status"] = washerStatus;

    JsonObject tvObj = doc.createNestedObject("tv");
    tvObj["power"] = tvPower;

    JsonObject acObj = doc.createNestedObject("ac");
    acObj["power"] = acPower;
    acObj["temp"] = acTargetTemp;
    acObj["targetTemperature"] = acTargetTemp;
    acObj["irEncodesTemperature"] = true;

    JsonObject irObj = doc.createNestedObject("ir");
    irObj["learning"] = isLearningActive;
    irObj["hasCode"] = hasNewIrCode;
    irObj["captureId"] = currentCaptureId;
    irObj["buttonName"] = activeButtonName;
    irObj["buttonType"] = activeButtonType;
    irObj["applianceId"] = activeApplianceId;
    irObj["protocol"] = lastCapturedProtocol;
    irObj["bits"] = lastCapturedBits;
    irObj["data"] = lastCapturedCode;

    String response;
    serializeJson(doc, response);
    server.send(200, "application/json", response);
}

void handleApiSensors() {
    sendCorsHeaders();
    if (!requireAuth()) return;
    StaticJsonDocument<256> doc;
    if (dhtSensorValid) {
        doc["temperature"] = currentTemperature;
        doc["humidity"] = currentHumidity;
        doc["connected"] = true;
    } else {
        doc["temperature"] = nullptr;
        doc["humidity"] = nullptr;
        doc["connected"] = false;
    }
    doc["unit"] = "°C";
    doc["zone"] = "Bedroom";
    doc["sensor"] = "DHT22";

    String response;
    serializeJson(doc, response);
    server.send(200, "application/json", response);
}

void handleApiControl() {
    sendCorsHeaders();
    if (!requireAuth()) return;
    if (server.method() != HTTP_POST) {
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
        return;
    }
    String device = server.arg("device");

    if (device == "light") {
        lastActuatorActionTime = millis();
        if (server.hasArg("power")) lightPower = (server.arg("power") == "1" || server.arg("power") == "true");
        if (server.hasArg("brightness")) lightBrightness = constrain(server.arg("brightness").toInt(), 0, 100);
        setLightPwm(lightPower ? map(lightBrightness, 0, 100, 0, 255) : 0);

        StaticJsonDocument<256> mqttDoc;
        mqttDoc["power"] = lightPower;
        mqttDoc["brightness"] = lightBrightness;
        char topic[128];
        snprintf(topic, sizeof(topic), "smarthome/%s/light/light-003/state", DEVICE_ID);
        publishMqttMessage(topic, mqttDoc);
    }
    else if (device == "night_lamp" || device == "night-lamp" || device == "light-002") {
        lastActuatorActionTime = millis();
        if (server.hasArg("power")) nightLampPower = (server.arg("power") == "1" || server.arg("power") == "true");
        if (server.hasArg("brightness")) nightLampBrightness = constrain(server.arg("brightness").toInt(), 0, 100);
        setNightLampPwm(nightLampPower ? map(nightLampBrightness, 0, 100, 0, 255) : 0);

        StaticJsonDocument<256> mqttDoc;
        mqttDoc["power"] = nightLampPower;
        mqttDoc["brightness"] = nightLampBrightness;
        char topic[128];
        snprintf(topic, sizeof(topic), "smarthome/%s/light/light-002/state", DEVICE_ID);
        publishMqttMessage(topic, mqttDoc);
    }
    else if (device == "fan") {
        if (server.hasArg("power")) fanPower = (server.arg("power") == "1" || server.arg("power") == "true");
        if (server.hasArg("speed")) {
            fanSpeed = constrain(server.arg("speed").toInt(), 0, 100);
            if (fanSpeed > 0 && !server.hasArg("power")) fanPower = true;
            else if (fanSpeed == 0) fanPower = false;
        }
        if (server.hasArg("direction")) {
            String dir = server.arg("direction");
            setFanDirection(dir == "forward" || dir == "1" || dir == "cw");
        }
        updateFanHardware();

        StaticJsonDocument<256> mqttDoc;
        mqttDoc["power"] = fanPower;
        mqttDoc["speed"] = fanSpeed;
        mqttDoc["forward"] = fanForward;
        mqttDoc["direction"] = fanForward ? "forward" : "reverse";
        mqttDoc["preset"] = (fanSpeed <= 33) ? "Low" : (fanSpeed <= 66) ? "Medium" : "High";
        char topic[128];
        snprintf(topic, sizeof(topic), "smarthome/%s/fan/fan-001/state", DEVICE_ID);
        publishMqttMessage(topic, mqttDoc);
    }
    else if (device == "washer" || device == "washing_machine" || device == "washing-machine") {
        if (server.hasArg("power")) washerPower = (server.arg("power") == "1" || server.arg("power") == "true");
        if (server.hasArg("status")) washerStatus = server.arg("status");
        if (!washerPower) { 
            washerStatus = "idle"; 
            washerAgitatePhase = 0; 
            setWasherMotor(0, 0); 
        } else {
            if (!server.hasArg("status") || washerStatus == "idle") {
                washerStatus = "running";
            }
            washerAgitatePhase = 0;
            lastWasherPhase = millis();
        }

        StaticJsonDocument<256> mqttDoc;
        mqttDoc["power"] = washerPower;
        mqttDoc["status"] = washerStatus;
        char topic[128];
        snprintf(topic, sizeof(topic), "smarthome/%s/washing-machine/washer-001/state", DEVICE_ID);
        publishMqttMessage(topic, mqttDoc);
    }
    else if (device == "tv") {
        if (server.hasArg("power")) tvPower = (server.arg("power") == "1" || server.arg("power") == "true");
        showTvCommandOnOled(tvPower ? "POWER ON" : "POWER OFF", true);

        StaticJsonDocument<256> mqttDoc;
        mqttDoc["power"] = tvPower;
        char topic[128];
        snprintf(topic, sizeof(topic), "smarthome/%s/tv/tv-001/state", DEVICE_ID);
        publishMqttMessage(topic, mqttDoc);
    }
    else if (device == "ac") {
        if (server.hasArg("power")) {
            acPower = (server.arg("power") == "1" || server.arg("power") == "true");
            acState.power = acPower;
        }
        if (server.hasArg("temp")) {
            acTargetTemp = constrain(server.arg("temp").toInt(), 16, 30);
            acState.degrees = (float)acTargetTemp;
        }
        if (server.hasArg("mode")) {
            acState.mode = IRac::strToOpmode(server.arg("mode").c_str(), stdAc::opmode_t::kCool);
        }
        if (server.hasArg("fan")) {
            acState.fan = IRac::strToFanspeed(server.arg("fan").c_str(), stdAc::fanspeed_t::kAuto);
        }
        digitalWrite(PIN_AC_LED, acPower ? HIGH : LOW);

        bool sent = blastAcStateIR();

        StaticJsonDocument<256> mqttDoc;
        mqttDoc["power"] = acPower;
        mqttDoc["temperature"] = acTargetTemp;
        mqttDoc["targetTemperature"] = acTargetTemp;
        mqttDoc["irEncodesTemperature"] = true;
        mqttDoc["irTransmitted"] = sent;
        char topic[128];
        snprintf(topic, sizeof(topic), "smarthome/%s/ac/ac-001/state", DEVICE_ID);
        publishMqttMessage(topic, mqttDoc);
    }

    StaticJsonDocument<256> resDoc;
    resDoc["success"] = true;
    resDoc["device"] = device;
    if (device == "light") {
        resDoc["power"] = lightPower;
        resDoc["brightness"] = lightBrightness;
    } else if (device == "night_lamp" || device == "night-lamp" || device == "light-002") {
        resDoc["power"] = nightLampPower;
        resDoc["brightness"] = nightLampBrightness;
    } else if (device == "fan") {
        resDoc["power"] = fanPower;
        resDoc["speed"] = fanSpeed;
        resDoc["direction"] = fanForward ? "forward" : "reverse";
    } else if (device == "washer" || device == "washing_machine" || device == "washing-machine") {
        resDoc["power"] = washerPower;
        resDoc["status"] = washerStatus;
    } else if (device == "tv") {
        resDoc["power"] = tvPower;
    } else if (device == "ac") {
        resDoc["power"] = acPower;
        resDoc["temperature"] = acTargetTemp;
        resDoc["targetTemperature"] = acTargetTemp;
        resDoc["irEncodesTemperature"] = true;
    }
    String out;
    serializeJson(resDoc, out);
    server.send(200, "application/json", out);
}

void handleApiWifi() {
    sendCorsHeaders();
    if (!requireAuth()) return;
    if (server.method() != HTTP_POST) {
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
        return;
    }
    if (!server.hasArg("ssid")) {
        server.send(400, "application/json", "{\"success\":false,\"error\":\"Missing ssid parameter\"}");
        return;
    }
    String ssid = server.arg("ssid");
    String pass = server.hasArg("pass") ? server.arg("pass") : "";
    if (!isValidSsid(ssid) || !isValidWifiPass(pass)) {
        server.send(400, "application/json", "{\"success\":false,\"error\":\"Invalid ssid or password length\"}");
        return;
    }
    customStaSSID = ssid;
    customStaPass = pass;
    Serial.printf("[WiFi Provisioning] Received new SSID: %s. Connecting in background...\n", customStaSSID.c_str());
    WiFi.begin(customStaSSID.c_str(), customStaPass.c_str());
    staConnecting = true;
    staConnectStartTime = millis();

    StaticJsonDocument<256> resDoc;
    resDoc["success"] = true;
    resDoc["status"] = "connecting";
    resDoc["ssid"] = customStaSSID;
    String out;
    serializeJson(resDoc, out);
    server.send(200, "application/json", out);
}

void handleCorsPreflight() {
    sendCorsHeaders();
    server.send(204);
}

void handleApiIrSendPost() {
    sendCorsHeaders();
    if (!requireAuth()) return;
    if (!server.hasArg("plain")) {
        server.send(400, "application/json", "{\"error\":\"Missing request body\"}");
        return;
    }
    DynamicJsonDocument doc(8192);
    DeserializationError err = deserializeJson(doc, server.arg("plain"));
    if (err) {
        server.send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
        return;
    }
    sendIrCommand(doc);
    server.send(200, "application/json", "{\"success\":true,\"status\":\"transmitted\"}");
}

void handleApiIrCaptured() {
    sendCorsHeaders();
    if (!requireAuth()) return;
    DynamicJsonDocument doc(8192);
    doc["success"] = true;
    doc["hasCode"] = hasNewIrCode;
    doc["captureId"] = currentCaptureId;
    doc["listening"] = isLearningActive;
    doc["buttonName"] = activeButtonName;
    doc["buttonType"] = activeButtonType;
    doc["applianceId"] = activeApplianceId;
    doc["protocol"] = lastCapturedProtocol;
    doc["bits"] = lastCapturedBits;
    doc["data"] = lastCapturedCode;
    if (lastCapturedAcState.length() > 0) {
        doc["acState"] = lastCapturedAcState;
        doc["stateBytes"] = lastCapturedStateBytes;
    }
    JsonArray rawArr = doc.createNestedArray("rawTimings");
    for (uint16_t i = 0; i < lastRawTimingsCount; i++) {
        rawArr.add(lastRawTimings[i]);
    }
    String res;
    serializeJson(doc, res);
    server.send(200, "application/json", res);
}

// -----------------------------------------------------------------------------
// Initialization & Main Lifecycle
// -----------------------------------------------------------------------------

void setup() {
    Serial.begin(115200);
    delay(500);

    Serial.println("\n[System] EDITH Home ESP32 Hardware Node Initialized");
    Serial.printf("[System] Device ID: %s | Firmware: %s\n", DEVICE_ID, FIRMWARE_VERSION);

    // 1. Initialize PWM for Bedroom Normal Light (GPIO 32) & Night Lamp (GPIO 33)
    setupPwmLight();
    setLightPwm(0);
    setNightLampPwm(0);

    // 2. Initialize TB6612FNG Dual Motor Driver (Fan: Motor A, Washer: Motor B)
    setupMotorDriver();
    Serial.println("[Hardware] TB6612FNG Motor Driver initialized (Fan: PWMA=23, AIN1=13, AIN2=GND | Washer: Moved to Node 2).");

    // 3. Initialize appliance indicator LEDs
    pinMode(PIN_AC_LED, OUTPUT);
    digitalWrite(PIN_AC_LED, LOW);

    // 4. Initialize SSD1306 OLED Display (I2C SDA=21, SCL=22)
    initOled();

    // 4b. Initialize INA219 DC Power Sensor (0x40 on shared I2C Wire bus)
    if (ina219.begin(&Wire)) {
        ina219.INA219_CALIBRATION();
        ina219Active = true;
        Serial.println("[Node 1 INA219] DC Power sensor initialized at 0x40 on Wire bus (SDA=21, SCL=22).");
    } else {
        ina219Active = false;
        Serial.println("[Node 1 INA219] Sensor not detected at 0x40. Power monitoring disabled.");
    }

    // 5. Initialize tactile push buttons (INPUT_PULLUP for standard GPIOs, INPUT for ADC1 34-39)
    for (size_t i = 0; i < NUM_BUTTONS; i++) {
        if (buttons[i].pin >= 34) {
            pinMode(buttons[i].pin, INPUT);
        } else {
            pinMode(buttons[i].pin, INPUT_PULLUP);
        }
        buttons[i].lastReading = digitalRead(buttons[i].pin);
        buttons[i].stableState = buttons[i].lastReading;
        buttons[i].lastDebounceTime = 0;
    }
    Serial.println("[Hardware] Tactile buttons initialized (Light=4, NightLamp=16, Fan=18, AC=17, TV=5 - all with internal pullups).");

    // 6. Initialize IR subsystem (Dual Transmitters: AC & TV + Loopback Receiver)
    pinMode(PIN_IR_RECEIVER, INPUT_PULLUP);
    pinMode(PIN_IR_TX_AC, OUTPUT);
    digitalWrite(PIN_IR_TX_AC, LOW);
    pinMode(PIN_IR_TX_TV, OUTPUT);
    digitalWrite(PIN_IR_TX_TV, LOW);

    irsendAC.begin();
    irsendTV.begin();
    irrecv.enableIRIn();

    loadAcConfigFromNVS();
    initDefaultIrSignal();

    Serial.println();
    Serial.println("=========================================");
    Serial.println(" ESP32 DUAL IR TRANSMITTER & OLED READY");
    Serial.printf(" IR Receiver Pin: %d (VS1838B 38kHz Active Demodulator)\n", PIN_IR_RECEIVER);
    Serial.printf(" AC Transmitter:  %d (Dedicated to Real Room AC)\n", PIN_IR_TX_AC);
    Serial.printf(" TV Transmitter:  %d (Dedicated to Virtual TV / OLED Loopback)\n", PIN_IR_TX_TV);
    Serial.println(" Loopback Rule:   TV display updates ONLY when VS1838B optically decodes Sony hex code!");
    Serial.println(" Commands:        T = Transmit AC | P = Print saved signal");
    Serial.println("=========================================");
    Serial.println();

    // 7. Initialize DHT environmental sensor (Supports both DHT22 and DHT11 auto-detection)
    pinMode(PIN_DHT_SENSOR, INPUT_PULLUP);
    dht22.begin();
    dht11.begin();

    // 8. Configure Wi-Fi in dual mode (SoftAP + Station)
    WiFi.mode(WIFI_AP_STA);
    WiFi.setAutoReconnect(true);
    WiFi.persistent(true);
    
    if (WiFi.softAP(AP_SSID, AP_PASSWORD, AP_CHANNEL)) {
        Serial.printf("[WiFi] Access Point started: SSID='%s' | IP=http://%s/\n", AP_SSID, WiFi.softAPIP().toString().c_str());
    }

    if (MDNS.begin("esp32-bedroom")) {
        Serial.println("[mDNS] Responder active: http://esp32-bedroom.local/");
    }

    if (customStaSSID.length() > 0) {
        Serial.printf("[WiFi-STA] Connecting to '%s'...\n", customStaSSID.c_str());
        WiFi.begin(customStaSSID.c_str(), customStaPass.c_str());
    }

    // 9. Register HTTP REST API endpoints
    server.on("/", HTTP_GET, handleRoot);
    server.on("/api/status", HTTP_GET, handleApiStatus);
    server.on("/api/sensors", HTTP_GET, handleApiSensors);

    server.on("/api/control", HTTP_POST, handleApiControl);
    server.on("/api/control", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
    });

    server.on("/api/wifi", HTTP_POST, handleApiWifi);
    server.on("/api/wifi", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
    });

    server.on("/api/status", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/api/sensors", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/api/control", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/api/wifi", HTTP_OPTIONS, handleCorsPreflight);

    // Direct hardware motor endpoints (compatible with test sketch)
    server.on("/speed", HTTP_POST, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        if (!server.hasArg("value")) {
            server.send(400, "text/plain", "Missing speed value");
            return;
        }
        fanSpeed = constrain(server.arg("value").toInt(), 0, 100);
        fanPower = (fanSpeed > 0);
        updateFanHardware();
        server.send(200, "text/plain", "Speed set to " + String(fanSpeed) + "%");
    });
    server.on("/speed", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "text/plain", "Method Not Allowed: Use POST");
    });

    server.on("/start", HTTP_POST, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        fanPower = true;
        if (fanSpeed == 0) fanSpeed = 60;
        updateFanHardware();
        server.send(200, "text/plain", "Motor started");
    });
    server.on("/start", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "text/plain", "Method Not Allowed: Use POST");
    });

    server.on("/stop", HTTP_POST, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        fanPower = false;
        updateFanHardware();
        server.send(200, "text/plain", "Motor stopped");
    });
    server.on("/stop", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "text/plain", "Method Not Allowed: Use POST");
    });

    server.on("/direction", HTTP_POST, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        if (!server.hasArg("value")) {
            server.send(400, "text/plain", "Missing direction");
            return;
        }
        String d = server.arg("value");
        if (d != "forward" && d != "reverse") {
            server.send(400, "text/plain", "Invalid direction");
            return;
        }
        setFanDirection(d == "forward");
        server.send(200, "text/plain", "Direction changed. Press START to run.");
    });
    server.on("/direction", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "text/plain", "Method Not Allowed: Use POST");
    });

    server.on("/status", HTTP_GET, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        String json = "{\"speed\":" + String(fanSpeed) +
                      ",\"running\":" + (fanPower ? "true" : "false") +
                      ",\"forward\":" + (fanForward ? "true" : "false") + "}";
        server.send(200, "application/json", json);
    });

    server.on("/speed", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/start", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/stop", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/direction", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/status", HTTP_OPTIONS, handleCorsPreflight);

    // Local IR Remote Training & Blasting Endpoints (Option B: Offline Local Hotspot)
    server.on("/api/ir/learn", HTTP_POST, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        String btn = server.hasArg("buttonName") ? server.arg("buttonName") : "Button";
        String app = server.hasArg("applianceId") ? server.arg("applianceId") : "ac-001";
        String typ = server.hasArg("buttonType") ? server.arg("buttonType") : "custom";
        startIrLearningMode("req-local", app.c_str(), btn.c_str(), typ.c_str());
        server.send(200, "application/json", "{\"success\":true,\"status\":\"listening\"}");
    });
    server.on("/api/ir/learn", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
    });

    server.on("/api/ir/captured", HTTP_GET, handleApiIrCaptured);

    server.on("/api/ir/send", HTTP_POST, handleApiIrSendPost);
    server.on("/api/ir/send", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
    });

    // Direct IR transmit endpoint
    server.on("/api/ir/transmit", HTTP_POST, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        if (!signalSaved) {
            server.send(400, "application/json", "{\"success\":false,\"error\":\"No IR signal saved in RAM\"}");
            return;
        }
        transmitSavedSignal();
        server.send(200, "application/json", "{\"success\":true,\"status\":\"transmitted\",\"protocol\":\"" + typeToString(savedProtocol) + "\"}");
    });
    server.on("/api/ir/transmit", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
    });
    server.on("/api/ir/transmit", HTTP_OPTIONS, handleCorsPreflight);

    server.on("/api/ir/last", HTTP_GET, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        DynamicJsonDocument doc(8192);
        doc["success"] = true;
        doc["signalSaved"] = signalSaved;
        doc["protocol"] = typeToString(savedProtocol);
        doc["bits"] = savedBits;
        char hexB[32];
        snprintf(hexB, sizeof(hexB), "0x%llX", (unsigned long long)savedHex);
        doc["hex"] = String(hexB);
        doc["rawLength"] = savedRawLength;
        JsonArray rawArr = doc.createNestedArray("rawTimings");
        uint16_t maxN = savedRawLength > 700 ? 700 : savedRawLength;
        for (uint16_t i = 0; i < maxN; i++) {
            rawArr.add(savedRaw[i]);
        }
        String out;
        serializeJson(doc, out);
        server.send(200, "application/json", out);
    });
    server.on("/api/ir/last", HTTP_OPTIONS, handleCorsPreflight);

    server.on("/api/mqtt", HTTP_POST, []() {
        sendCorsHeaders();
        if (!requireAuth()) return;
        if (!server.hasArg("broker")) {
            server.send(400, "application/json", "{\"success\":false,\"error\":\"Missing broker parameter\"}");
            return;
        }
        String broker = server.arg("broker");
        if (!isValidBroker(broker)) {
            server.send(400, "application/json", "{\"success\":false,\"error\":\"Invalid broker hostname/IP\"}");
            return;
        }
        long port = currentMqttPort;
        if (server.hasArg("port")) {
            port = server.arg("port").toInt();
            if (!isValidPort(port)) {
                server.send(400, "application/json", "{\"success\":false,\"error\":\"Invalid port number (1-65535)\"}");
                return;
            }
        }
        currentMqttBroker = broker;
        currentMqttPort = (int)port;
        client.setServer(currentMqttBroker.c_str(), currentMqttPort);
        client.disconnect();
        Serial.printf("[MQTT Config] Updated broker to %s:%d\n", currentMqttBroker.c_str(), currentMqttPort);
        server.send(200, "application/json", "{\"success\":true,\"broker\":\"" + currentMqttBroker + "\",\"port\":" + String(currentMqttPort) + "}");
    });
    server.on("/api/mqtt", HTTP_GET, []() {
        sendCorsHeaders();
        server.send(405, "application/json", "{\"error\":\"Method Not Allowed: Use POST\"}");
    });
    server.on("/api/mqtt", HTTP_OPTIONS, handleCorsPreflight);

    server.on("/api/ir/learn", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/api/ir/captured", HTTP_OPTIONS, handleCorsPreflight);
    server.on("/api/ir/send", HTTP_OPTIONS, handleCorsPreflight);
    const char* hdrs[] = {"Accept", "X-Device-Key", "Authorization"};
    server.collectHeaders(hdrs, 3);

    server.begin();
    Serial.println("[HTTP] REST API server listening on port 80.");

    // 10. Configure MQTT broker parameters
    client.setServer(MQTT_BROKER, MQTT_PORT);
    client.setCallback(mqttCallback);
    client.setBufferSize(5120);

    Serial.println("[System] Initialization complete. Node running.\n");
}

void loop() {
    // 1. Process HTTP REST API client requests
    server.handleClient();

    // 2. Poll hardware push buttons for tactile input
    updatePhysicalButtons();

    // 3. Monitor Wi-Fi station connection status & active auto-reconnect
    static bool staWasConnected = false;
    static unsigned long lastStaReconnectAttempt = 0;
    if (WiFi.status() == WL_CONNECTED) {
        if (!staWasConnected) {
            staWasConnected = true;
            Serial.printf("\n[WiFi-STA] Connected successfully! Station IP: %s\n", WiFi.localIP().toString().c_str());
        }
    } else {
        if (staWasConnected) {
            staWasConnected = false;
            Serial.println("\n[WiFi-STA] Disconnected from hotspot. Auto-reconnecting in background...");
        }
        // Actively retry connecting to the hotspot every 8 seconds if disconnected
        if (millis() - lastStaReconnectAttempt >= 8000) {
            lastStaReconnectAttempt = millis();
            if (customStaSSID.length() > 0) {
                Serial.printf("[WiFi-STA] Retrying connection to '%s'...\n", customStaSSID.c_str());
                WiFi.disconnect();
                WiFi.begin(customStaSSID.c_str(), customStaPass.c_str());
            }
        }
    }

    // 4. Maintain MQTT broker connection
    if (WiFi.status() == WL_CONNECTED) {
        if (!client.connected()) {
            unsigned long now = millis();
            if (now - lastReconnectAttempt > 4000) {
                lastReconnectAttempt = now;
                if (reconnectMQTT()) {
                    lastReconnectAttempt = 0;
                }
            }
        } else {
            client.loop();

            // Periodic heartbeat every 5 seconds to keep backend presence active
            static unsigned long lastHeartbeat = 0;
            if (millis() - lastHeartbeat >= 5000) {
                lastHeartbeat = millis();
                StaticJsonDocument<128> hb;
                hb["status"] = "online";
                hb["uptime"] = millis() / 1000;
                hb["ina219"] = ina219Active;
                publishMqttMessage(TOPIC_STATUS, hb);
            }
        }
    }

    // 5. Motor A (Ceiling Fan) operation
    unsigned long now = millis();

    // 6. Process incoming IR signals and learning mode
    loopIRHandler();

    if (tvTxPending && (millis() - tvTxPendingSince > 600)) {
        tvTxPending = false;
        Serial.printf("[OPTICAL IR] NO ECHO for 0x%03llX - receiver did not hear the TX LED. Display NOT changed. "
                      "Check TX LED wiring and aim it at the VS1838B.\n", (unsigned long long)tvTxPendingCode);
    }

    // 7. Process Serial Commands (T = Transmit, P = Print)
    processSerialCommands();

    // 8. Telemetry: poll DHT22 / DHT11 sensor every 2 seconds
    if (now - lastSensorPoll > 2000) {
        lastSensorPoll = now;
        float t = dht22.readTemperature();
        float h = dht22.readHumidity();

        // Auto-fallback: if DHT22 read fails/returns NaN, try DHT11 protocol
        if (isnan(t) || isnan(h)) {
            t = dht11.readTemperature();
            h = dht11.readHumidity();
        }

        if (!isnan(t) && !isnan(h) && t > -40.0f && t < 85.0f && h >= 0.0f && h <= 100.0f) {
            currentTemperature = t;
            currentHumidity = h;
            dhtSensorValid = true;

            if (client.connected()) {
                StaticJsonDocument<256> doc;
                doc["sensorType"] = "room_temperature";
                doc["temperature"] = t;
                doc["value"] = t;
                doc["humidity"] = h;
                doc["unit"] = "°C";
                doc["zone"] = "Bedroom";

                // Published once under room-001 to prevent duplicate telemetry storage
                char roomTopic[128];
                snprintf(roomTopic, sizeof(roomTopic), "smarthome/%s/sensors/room-001/data", DEVICE_ID);
                publishMqttMessage(roomTopic, doc);
            }
        } else {
            dhtSensorValid = false;
        }

        // Live Standby Display Update: Refresh OLED with real sensor data whenever TV is OFF!
        #if HAS_OLED
        if (!tvPower) {
            showStandbyScreen();
        }
        #endif
    }

    #if HAS_OLED
    if (tvPower) {
        updateChannelAnimation(oledDisplay, tvChannel, tvVolume, tvMuted, currentTemperature, currentHumidity);
    }
    #endif

    // 9. DC Power Telemetry: Poll INA219 every 1s with sample averaging
    static unsigned long lastPowerPoll = 0;
    if (ina219Active && (now - lastPowerPoll >= 1000)) {
        lastPowerPoll = now;
        const int SAMPLES = 8;
        float vSum = 0.0f, cSum = 0.0f, pSum = 0.0f;
        for (int i = 0; i < SAMPLES; i++) {
            vSum += ina219.getBusVoltage_V();
            cSum += ina219.getCurrent_mA();
            pSum += ina219.getPower_mW();
            delay(1);
        }
        float voltage = vSum / SAMPLES;
        float current_mA = cSum / SAMPLES;
        float power_mW = pSum / SAMPLES;

        if (client.connected()) {
            StaticJsonDocument<256> pDoc;
            pDoc["voltage"] = voltage;
            pDoc["current_mA"] = current_mA;
            pDoc["power_mW"] = power_mW;
            pDoc["ts"] = millis();

            char pTopic[128];
            snprintf(pTopic, sizeof(pTopic), "smarthome/%s/sensors/%s/data", DEVICE_ID, INA219_SENSOR_ID);
            publishMqttMessage(pTopic, pDoc);
        }
    }

    delay(2);
}
