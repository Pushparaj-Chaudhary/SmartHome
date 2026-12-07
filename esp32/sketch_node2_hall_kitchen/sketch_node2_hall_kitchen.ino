/**
 * @file sketch_node2_hall_kitchen.ino
 * @brief EDITH Home ESP32 Node 2 - Hall & Kitchen Firmware
 *
 * REQUIRED DEFINES in secrets.h:
 * - WIFI_SSID        : Wi-Fi network SSID (STA mode)
 * - WIFI_PASSWORD    : Wi-Fi network password (STA mode)
 * - AP_PASSWORD      : SoftAP WPA2 password (min 8 characters)
 * - API_KEY          : Secret pre-shared key for REST API auth (X-Device-Key)
 * - MQTT_USER        : MQTT username (typically DEVICE_ID "esp32-node-02")
 * - MQTT_PASS        : MQTT device password
 * - ALLOWED_ORIGIN   : CORS Allowed Origin (e.g. "http://localhost:5173" or "")
 *
 * Microcontroller Node 2 controls:
 * 1. Hall Normal Light (GPIO 32 LED / Relay, Physical Button: GPIO 21)
 * 2. Refrigerator (GPIO 33 LED, Physical Button: GPIO 22)
 * 3. Washing Machine:
 *    - Status LED: GPIO 25
 *    - Drum Motor: TB6612 Motor B (PWMB = GPIO 4, BIN1 = GPIO 16, BIN2 = GPIO 17)
 *    - Physical Button: GPIO 23
 *
 * Note on TB6612 Shared Motor Module (Option 2):
 * - Motor A (Ceiling Fan) is wired to ESP32 #1 (PWMA=23, AIN1=13, AIN2=GND)
 * - Motor B (Washing Machine) is wired to ESP32 #2 (PWMB=4, BIN1=16, BIN2=17)
 * - COMMON GROUND: ESP32 #1 GND, ESP32 #2 GND, and TB6612 GND must be connected together!
 * - STBY: Connected to 3.3V
 */

#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_INA219.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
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
#define AP_SSID             "esp32-hall-kitchen"
#define AP_CHANNEL          1

#define MQTT_BROKER         "192.168.137.1" // Change to your laptop LAN/Hotspot IP
#define MQTT_PORT           1883
#define DEVICE_ID           "esp32-node-02"
#define FIRMWARE_VERSION    "v3.4.0-hall-kitchen"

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

// -----------------------------------------------------------------------------
// Hardware GPIO Pinout Assignments
// -----------------------------------------------------------------------------
// Outputs: Status Indicators & Lights
#define PIN_HALL_LIGHT_LED   32  // Hall normal light output (PWM/Relay)
#define PIN_FRIDGE_LED       33  // Refrigerator status LED
#define PIN_WASHER_LED       25  // Washing machine status LED

// TB6612FNG Dual H-Bridge Motor Driver (Motor B: Washing Machine Drum Motor)
#define PIN_WASHER_PWMB      4   // Washer drum motor PWM speed control (GPIO 4)
#define PIN_WASHER_BIN1      16  // Washer drum motor direction IN1 (GPIO 16)
#define PIN_WASHER_BIN2      17  // Washer drum motor direction IN2 (GPIO 17)

// Tactile Push Buttons (Active LOW, internal INPUT_PULLUP - No external resistors needed!)
#define PIN_BTN_HALL_LIGHT   21  // Tactile button for Hall Light (GPIO 21 to GND)
#define PIN_BTN_FRIDGE       22  // Tactile button for Refrigerator (GPIO 22 to GND)
#define PIN_BTN_WASHER       23  // Tactile button for Washing Machine (GPIO 23 to GND)

// INA219 DC Power Sensor Configuration (Node 2 - Motor Driver Supply: TB6612FNG VM for Washer)
// GPIO 21 and 22 are buttons, so dedicated Wire I2C bus uses GPIO 26 & 27
#define INA219_SENSOR_ID     "power-washer"
#define INA219_APPLIANCE_ID  "washer-001"
#define PIN_INA219_SDA       26  // INA219 I2C SDA (GPIO 26)
#define PIN_INA219_SCL       27  // INA219 I2C SCL (GPIO 27)
#define INA219_I2C_ADDRESS   0x40
#define INA219_CALIBRATION   setCalibration_32V_2A
static Adafruit_INA219 ina219(INA219_I2C_ADDRESS);
static bool ina219Active = false;

// PWM Timer
#define PWM_LIGHT_CHANNEL    0
#define PWM_FREQUENCY        5000
#define PWM_RESOLUTION       8

// Appliance States
static bool hallLightPower = false;
static int  hallLightBrightness = 85;

static bool fridgePower = false;
static bool washerPower = false;
static String washerStatus = "idle";
static int  washerAgitatePhase = 0;      // 0: CW, 1: Pause, 2: CCW, 3: Pause
static unsigned long lastWasherPhase = 0;

// Timers
static unsigned long lastReconnectAttempt = 0;
static unsigned long lastActuatorActionTime = 0;

// Function Prototypes
void publishMqttMessage(const char* topic, JsonDocument& doc);
void publishAllStates();
void sendCorsHeaders();
void setWasherMotor(int duty, int dir);

// -----------------------------------------------------------------------------
// PWM Driver for Hall Light & Motor B
// -----------------------------------------------------------------------------
static void setupPwmHallLight() {
#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcAttach(PIN_HALL_LIGHT_LED, PWM_FREQUENCY, PWM_RESOLUTION);
#else
    ledcSetup(PWM_LIGHT_CHANNEL, PWM_FREQUENCY, PWM_RESOLUTION);
    ledcAttachPin(PIN_HALL_LIGHT_LED, PWM_LIGHT_CHANNEL);
#endif
}

static void setHallLightPwm(int duty) {
    int effectiveDuty = (duty > 0 && duty >= 200) ? 255 : duty;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
    ledcWrite(PIN_HALL_LIGHT_LED, effectiveDuty);
#else
    ledcWrite(PWM_LIGHT_CHANNEL, effectiveDuty);
#endif
}

static void setupWasherMotor() {
    pinMode(PIN_WASHER_BIN1, OUTPUT);
    pinMode(PIN_WASHER_BIN2, OUTPUT);
    pinMode(PIN_WASHER_PWMB, OUTPUT);
    digitalWrite(PIN_WASHER_BIN1, LOW);
    digitalWrite(PIN_WASHER_BIN2, LOW);
    analogWrite(PIN_WASHER_PWMB, 0);
}

// Motor B (Washer) Control: dir = 1 (CW), -1 (CCW), 0 (Stop)
void setWasherMotor(int duty, int dir) {
    if (duty > 0 && dir != 0) {
        if (dir > 0) {
            digitalWrite(PIN_WASHER_BIN1, HIGH);
            digitalWrite(PIN_WASHER_BIN2, LOW);
        } else {
            digitalWrite(PIN_WASHER_BIN1, LOW);
            digitalWrite(PIN_WASHER_BIN2, HIGH);
        }
        analogWrite(PIN_WASHER_PWMB, constrain(duty, 0, 255));
    } else {
        digitalWrite(PIN_WASHER_BIN1, LOW);
        digitalWrite(PIN_WASHER_BIN2, LOW);
        analogWrite(PIN_WASHER_PWMB, 0);
    }
}

// -----------------------------------------------------------------------------
// Debounced Tactile Buttons
// -----------------------------------------------------------------------------
struct PhysicalButton {
    uint8_t pin;
    void (*onPress)();
    int lastReading;
    int stableState;
    unsigned long lastDebounceTime;
};

void toggleHallLight();
void toggleFridge();
void toggleWasher();

static PhysicalButton buttons[] = {
    { PIN_BTN_HALL_LIGHT, toggleHallLight, HIGH, HIGH, 0 },
    { PIN_BTN_FRIDGE,     toggleFridge,    HIGH, HIGH, 0 },
    { PIN_BTN_WASHER,     toggleWasher,    HIGH, HIGH, 0 }
};
static const size_t NUM_BUTTONS = sizeof(buttons) / sizeof(buttons[0]);
static const unsigned long DEBOUNCE_DELAY_MS = 50;

static void updatePhysicalButtons() {
    unsigned long now = millis();
    if (now - lastActuatorActionTime < 500) return; // Debounce lockout

    for (size_t i = 0; i < NUM_BUTTONS; i++) {
        int reading = digitalRead(buttons[i].pin);
        if (reading != buttons[i].lastReading) {
            buttons[i].lastDebounceTime = now;
        }
        if ((now - buttons[i].lastDebounceTime) > DEBOUNCE_DELAY_MS) {
            if (reading != buttons[i].stableState) {
                buttons[i].stableState = reading;
                if (buttons[i].stableState == LOW) {
                    lastActuatorActionTime = now;
                    if (buttons[i].onPress != nullptr) buttons[i].onPress();
                }
            }
        }
        buttons[i].lastReading = reading;
    }
}

// -----------------------------------------------------------------------------
// Appliance Actions
// -----------------------------------------------------------------------------
void toggleHallLight() {
    hallLightPower = !hallLightPower;
    setHallLightPwm(hallLightPower ? map(hallLightBrightness, 0, 100, 0, 255) : 0);
    Serial.printf("[Button] GPIO 21 Hall Light toggled: %s (%d%%)\n", hallLightPower ? "ON" : "OFF", hallLightBrightness);

    StaticJsonDocument<256> doc;
    doc["power"] = hallLightPower;
    doc["brightness"] = hallLightBrightness;
    publishMqttMessage("smarthome/" DEVICE_ID "/light/light-001/state", doc);
}

void toggleFridge() {
    fridgePower = !fridgePower;
    digitalWrite(PIN_FRIDGE_LED, fridgePower ? HIGH : LOW);
    Serial.printf("[Button] GPIO 22 Fridge toggled: %s\n", fridgePower ? "ON" : "OFF");

    StaticJsonDocument<256> doc;
    doc["power"] = fridgePower;
    publishMqttMessage("smarthome/" DEVICE_ID "/refrigerator/fridge-001/state", doc);
}

void toggleWasher() {
    washerPower = !washerPower;
    digitalWrite(PIN_WASHER_LED, washerPower ? HIGH : LOW);
    if (!washerPower) {
        washerStatus = "idle";
        washerAgitatePhase = 0;
        setWasherMotor(0, 0);
    } else {
        washerStatus = "running";
        washerAgitatePhase = 0;
        lastWasherPhase = millis();
    }
    Serial.printf("[Button] GPIO 23 Washer toggled: %s (LED=25, Motor B PWMB=4, BIN1=16, BIN2=17)\n", 
                  washerPower ? "RUNNING" : "STOPPED");

    StaticJsonDocument<256> doc;
    doc["power"] = washerPower;
    doc["status"] = washerStatus;
    publishMqttMessage("smarthome/" DEVICE_ID "/washing-machine/washer-001/state", doc);
}

// -----------------------------------------------------------------------------
// MQTT Message Handling
// -----------------------------------------------------------------------------
void publishMqttMessage(const char* topic, JsonDocument& doc) {
    if (!client.connected()) return;
    String buffer;
    serializeJson(doc, buffer);
    client.publish(topic, (const uint8_t*)buffer.c_str(), buffer.length(), false);
    client.loop();
}

void handleCommand(char* topic, byte* payload, unsigned int length) {
    const char* expectedPrefix = "smarthome/" DEVICE_ID "/";
    if (strncmp(topic, expectedPrefix, strlen(expectedPrefix)) != 0) {
        return; // Ignore any MQTT message whose topic does not start with "smarthome/<DEVICE_ID>/"
    }

    char message[512];
    if (length >= sizeof(message)) length = sizeof(message) - 1;
    memcpy(message, payload, length);
    message[length] = '\0';

    String topicStr = String(topic);
    Serial.printf("[Node 2 MQTT RX] %s: %s\n", topic, message);

    StaticJsonDocument<512> doc;
    if (deserializeJson(doc, message)) return;

    // 1. Hall Light Command
    if (topicStr.indexOf("/light/") != -1 && topicStr.endsWith("/command")) {
        if (doc.containsKey("power")) hallLightPower = doc["power"].as<bool>();
        if (doc.containsKey("brightness")) hallLightBrightness = constrain(doc["brightness"].as<int>(), 0, 100);
        setHallLightPwm(hallLightPower ? map(hallLightBrightness, 0, 100, 0, 255) : 0);

        StaticJsonDocument<256> state;
        state["power"] = hallLightPower;
        state["brightness"] = hallLightBrightness;
        publishMqttMessage("smarthome/" DEVICE_ID "/light/light-001/state", state);
    }
    // 2. Refrigerator Command
    else if (topicStr.indexOf("/refrigerator/") != -1 && topicStr.endsWith("/command")) {
        if (doc.containsKey("power")) fridgePower = doc["power"].as<bool>();
        digitalWrite(PIN_FRIDGE_LED, fridgePower ? HIGH : LOW);

        StaticJsonDocument<256> state;
        state["power"] = fridgePower;
        publishMqttMessage("smarthome/" DEVICE_ID "/refrigerator/fridge-001/state", state);
    }
    // 3. Washing Machine Command (Controls BOTH Motor B and Status LED directly on Node 2!)
    else if ((topicStr.indexOf("/washing-machine/") != -1 || topicStr.indexOf("/washing_machine/") != -1) && topicStr.endsWith("/command")) {
        if (doc.containsKey("power")) washerPower = doc["power"].as<bool>();
        if (doc.containsKey("status")) washerStatus = doc["status"].as<String>();
        digitalWrite(PIN_WASHER_LED, washerPower ? HIGH : LOW);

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

        Serial.printf("[Command] Node 2 Washer: Power=%d, Status=%s (LED=25, Motor B PWMB=4, BIN1=16, BIN2=17)\n", washerPower, washerStatus.c_str());

        StaticJsonDocument<256> state;
        state["power"] = washerPower;
        state["status"] = washerStatus;
        publishMqttMessage("smarthome/" DEVICE_ID "/washing-machine/washer-001/state", state);
    }
}

void publishAllStates() {
    StaticJsonDocument<256> lightDoc;
    lightDoc["power"] = hallLightPower;
    lightDoc["brightness"] = hallLightBrightness;
    publishMqttMessage("smarthome/" DEVICE_ID "/light/light-001/state", lightDoc);

    StaticJsonDocument<256> fridgeDoc;
    fridgeDoc["power"] = fridgePower;
    publishMqttMessage("smarthome/" DEVICE_ID "/refrigerator/fridge-001/state", fridgeDoc);

    StaticJsonDocument<256> washerDoc;
    washerDoc["power"] = washerPower;
    washerDoc["status"] = washerStatus;
    publishMqttMessage("smarthome/" DEVICE_ID "/washing-machine/washer-001/state", washerDoc);

    Serial.printf("[Node 2 MQTT] Published initial states -> Hall Light: %s (%d%%), Fridge: %s, Washer: %s\n",
                  hallLightPower ? "ON" : "OFF", hallLightBrightness,
                  fridgePower ? "ON" : "OFF", washerPower ? "ON" : "OFF");
}

static bool reconnectMQTT() {
    if (WiFi.status() != WL_CONNECTED && WiFi.softAPgetStationNum() == 0) return false;

    client.setServer(currentMqttBroker.c_str(), currentMqttPort);
    Serial.printf("[Node 2 MQTT] Connecting to %s:%d as '%s'...\n", currentMqttBroker.c_str(), currentMqttPort, DEVICE_ID);
    if (client.connect(DEVICE_ID, MQTT_USER, MQTT_PASS, "smarthome/" DEVICE_ID "/availability", 1, true, "offline")) {
        Serial.printf("[Node 2 MQTT] Connected to %s!\n", currentMqttBroker.c_str());
        client.publish("smarthome/" DEVICE_ID "/availability", "online", true);

        StaticJsonDocument<256> status;
        status["status"] = "online";
        status["firmware"] = FIRMWARE_VERSION;
        status["ip"] = WiFi.localIP().toString();
        status["ina219"] = ina219Active;
        publishMqttMessage("smarthome/" DEVICE_ID "/status", status);

        client.subscribe("smarthome/" DEVICE_ID "/#");
        publishAllStates();
        return true;
    }
    return false;
}

// -----------------------------------------------------------------------------
// Web & REST API Handlers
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

void handleCorsPreflight() {
    sendCorsHeaders();
    server.send(204);
}

void handleStatus() {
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
    StaticJsonDocument<512> doc;
    doc["device"] = DEVICE_ID;
    doc["firmware"] = FIRMWARE_VERSION;
    doc["assignedRoom"] = "Hall & Kitchen";
    doc["ina219"] = ina219Active;

    JsonObject lightObj = doc.createNestedObject("light");
    lightObj["power"] = hallLightPower;
    lightObj["brightness"] = hallLightBrightness;

    JsonObject fridgeObj = doc.createNestedObject("fridge");
    fridgeObj["power"] = fridgePower;

    JsonObject washerObj = doc.createNestedObject("washer");
    washerObj["power"] = washerPower;
    washerObj["status"] = washerStatus;

    String out;
    serializeJson(doc, out);
    server.send(200, "application/json", out);
}

// -----------------------------------------------------------------------------
// Main Setup & Loop
// -----------------------------------------------------------------------------
void setup() {
    Serial.begin(115200);
    delay(500);
    Serial.println("\n[Node 2] EDITH Home Hall & Kitchen ESP32 Starting...");

    // 1. Output LEDs
    setupPwmHallLight();
    setHallLightPwm(hallLightPower ? map(hallLightBrightness, 0, 100, 0, 255) : 0);

    pinMode(PIN_FRIDGE_LED, OUTPUT);
    digitalWrite(PIN_FRIDGE_LED, fridgePower ? HIGH : LOW);

    pinMode(PIN_WASHER_LED, OUTPUT);
    digitalWrite(PIN_WASHER_LED, washerPower ? HIGH : LOW);

    // 2. TB6612 Motor B (Washing Machine Drum Motor)
    setupWasherMotor();

    // 2b. Initialize INA219 DC Power Sensor (0x40 on dedicated Wire bus SDA=26, SCL=27)
    Wire.begin(PIN_INA219_SDA, PIN_INA219_SCL);
    if (ina219.begin(&Wire)) {
        ina219.INA219_CALIBRATION();
        ina219Active = true;
        Serial.println("[Node 2 INA219] DC Power sensor initialized at 0x40 (SDA=26, SCL=27).");
    } else {
        ina219Active = false;
        Serial.println("[Node 2 INA219] Sensor not detected at 0x40. Power monitoring disabled.");
    }

    // 3. Physical Buttons (Internal Pull-Up, Active LOW - no external resistors needed!)
    for (size_t i = 0; i < NUM_BUTTONS; i++) {
        pinMode(buttons[i].pin, INPUT_PULLUP);
        buttons[i].lastReading = digitalRead(buttons[i].pin);
        buttons[i].stableState = buttons[i].lastReading;
        buttons[i].lastDebounceTime = 0;
    }

    // 4. Wi-Fi SoftAP + Station
    WiFi.mode(WIFI_AP_STA);
    WiFi.softAP(AP_SSID, AP_PASSWORD, AP_CHANNEL);
    if (strlen(WIFI_SSID) > 0) {
        WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }

    MDNS.begin("esp32-hall");

    // 5. Web server
    const char* hdrs[] = {"Accept", "X-Device-Key", "Authorization"};
    server.collectHeaders(hdrs, 3);
    server.on("/api/status", HTTP_GET, handleStatus);
    server.on("/api/status", HTTP_OPTIONS, handleCorsPreflight);
    server.begin();

    // 6. MQTT client
    client.setServer(MQTT_BROKER, MQTT_PORT);
    client.setCallback(handleCommand);
    client.setBufferSize(2048);

    Serial.println("[Node 2] Ready. Hall Light=32 (Btn: 21), Fridge=33 (Btn: 22), Washer LED=25 & Motor B=4/16/17 (Btn: 23)\n");
}

void loop() {
    server.handleClient();
    updatePhysicalButtons();

    // Maintain MQTT connection
    if (WiFi.status() == WL_CONNECTED || WiFi.softAPgetStationNum() > 0) {
        if (!client.connected()) {
            unsigned long now = millis();
            if (now - lastReconnectAttempt > 4000) {
                lastReconnectAttempt = now;
                reconnectMQTT();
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
                publishMqttMessage("smarthome/" DEVICE_ID "/status", hb);
            }
        }
    }

    // Washer drum motor agitation via TB6612 (Motor B)
    unsigned long now = millis();
    if (washerPower && washerStatus == "spin") {
        setWasherMotor(255, 1); // Full speed spin cycle
    } else if (washerPower && (washerStatus == "running" || washerStatus == "wash")) {
        // Agitation: CW (1.2s) -> Pause (0.3s) -> CCW (1.2s) -> Pause (0.3s)
        if (washerAgitatePhase == 0) {
            setWasherMotor(120, 1);
            if (now - lastWasherPhase >= 1200) {
                washerAgitatePhase = 1;
                lastWasherPhase = now;
            }
        } else if (washerAgitatePhase == 1) {
            setWasherMotor(0, 0);
            if (now - lastWasherPhase >= 300) {
                washerAgitatePhase = 2;
                lastWasherPhase = now;
            }
        } else if (washerAgitatePhase == 2) {
            setWasherMotor(120, -1);
            if (now - lastWasherPhase >= 1200) {
                washerAgitatePhase = 3;
                lastWasherPhase = now;
            }
        } else {
            setWasherMotor(0, 0);
            if (now - lastWasherPhase >= 300) {
                washerAgitatePhase = 0;
                lastWasherPhase = now;
            }
        }
    } else {
        setWasherMotor(0, 0);
        washerAgitatePhase = 0;
    }

    // DC Power Telemetry: Poll INA219 every 1s with sample averaging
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

            publishMqttMessage("smarthome/" DEVICE_ID "/sensors/" INA219_SENSOR_ID "/data", pDoc);
        }
    }

    delay(2);
}
