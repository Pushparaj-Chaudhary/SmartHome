# EDITH Home Voice Command Reference Guide

This document contains the complete reference of all voice commands supported by the **EDITH Home (Embedded Device Intelligence & Technology Hub)** system. It covers every hardware appliance, environmental sensor queries, hardware presence checks, English phrasing, and conversational context handling. The voice assistant is English-only.

---

## 1. System Architecture & Language Engine

The voice subsystem runs **100% offline and on-premise** on the central hub without relying on third-party cloud APIs (Google Assistant, Alexa, or Siri).

* **Speech-to-Text (ASR):** Embedded `sherpa-onnx` with OpenAI Whisper ONNX models in English transcription mode.
* **Intent & Entity Parser:** Rule-based parser in [`backend/src/services/voice/intentParser.js`](file:///d:/project/Minor%20Project/SmartHomeDashboard/SmartHomeDashboard/backend/src/services/voice/intentParser.js) and [`lexicon.js`](file:///d:/project/Minor%20Project/SmartHomeDashboard/SmartHomeDashboard/backend/src/services/voice/lexicon.js).
* **Hardware Confirmation:** All actionable commands go through `sendAndConfirm()` in [`controlConfirmation.js`](file:///d:/project/Minor%20Project/SmartHomeDashboard/SmartHomeDashboard/backend/src/services/controlConfirmation.js) — EDITH only announces an action as successful after the ESP32 hardware reports its updated state.
* **Text-to-Speech (TTS):** Embedded Piper neural TTS synthesizing English voice replies (`en_US-amy-low`, `en_US-ryan-low`).

---

## 2. Appliance-by-Appliance Voice Commands

### A. Bedroom Normal Light (`light-003`)
* **Hardware:** ESP32 Node 1 (Bedroom), GPIO 32 (PWM LED / Relay Driver), Tactile Button on GPIO 4.
* **Disambiguation:** Differentiated from Bedside Night Lamp by room context and primary light priority.

| Action | English Commands | Expected Assistant Voice Reply |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the bedroom light"<br>"Turn on bedroom normal light"<br>"Switch on the bedroom light" | *"Sure! The bedroom light is now on."* |
| **Turn OFF** | "Turn off the bedroom light"<br>"Off the bedroom light"<br>"Switch off bedroom light"<br>"Bedroom light off" | *"The bedroom light has been switched off."* |
| **Brightness** | "Set bedroom light to 80%"<br>"Dim the bedroom light"<br>"Make bedroom light brighter" | *"The bedroom light brightness is now 80 percent."* |

> [!TIP]
> **Phonetic ASR Tolerance:** If speech-to-text transcribes "off" with a single 'f' (*"of the bedroom light"*), the parser automatically recognizes the imperative action and switches the light **OFF**, avoiding unintended activations.

---

### B. Bedside Night Lamp (`light-002`)
* **Hardware:** ESP32 Node 1 (Bedroom), GPIO 33 (PWM Warm Accent LED), Tactile Button on GPIO 16.
* **Disambiguation:** Explicitly addressed using keywords: `night lamp`, `lamp`, `bedside`, `night light`.

| Action | English Commands | Expected Assistant Voice Reply |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the night lamp"<br>"Turn on bedside lamp"<br>"Switch on the lamp" | *"Sure! The night lamp is now on."* |
| **Turn OFF** | "Turn off the night lamp"<br>"Turn off the lamp"<br>"Switch off bedside lamp" | *"The night lamp has been switched off."* |
| **Brightness** | "Set night lamp brightness to 20%"<br>"Dim the night lamp"<br>"Set lamp to minimum" | *"The night lamp brightness is now 20 percent."* |

---

### C. Master Ceiling Fan (`fan-001`)
* **Hardware:** ESP32 Node 1 (Bedroom), TB6612FNG Driver Channel A (PWMA GPIO 23, AIN1 GPIO 13, AIN2 to GND), Tactile Button on GPIO 18.

| Action | English Commands | Expected Assistant Voice Reply |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the fan"<br>"Start the bedroom fan"<br>"Switch on the fan" | *"Sure! The fan is now on."* |
| **Turn OFF** | "Turn off the fan"<br>"Stop the fan"<br>"Switch off the ceiling fan" | *"The fan has been switched off."* |
| **Speed (Percent)** | "Set fan speed to 70%"<br>"Put fan at 100%"<br>"Set fan to 40 percent" | *"The fan speed is now 70 percent."* |
| **Speed (Levels 1-5)** | "Set fan speed to 3"<br>"Set fan to speed 5"<br>"Fan speed 1" | *"The fan speed is now 60 percent."* *(Level 3 = 60%)* |
| **Speed Presets** | "Set fan to low"<br>"Set fan to medium"<br>"Set fan to maximum" | *"The fan speed is now 65 percent."* *(Medium = 65%)* |
| **Step Up / Down** | "Increase fan speed"<br>"Fan faster"<br>"Slow down the fan" | *"The fan speed is now 80 percent."* |

---

### D. Inverter Climate AC (`ac-001`)
* **Hardware:** ESP32 Node 1 (Bedroom), Optical IR Transmitter on GPIO 19 aimed at AC unit, Tactile Button on GPIO 17.
* **Range Protection:** Enforces safe operating temperatures strictly between **16°C and 30°C**.

| Action | English Commands | Expected Assistant Voice Reply |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the AC"<br>"Turn on air conditioner"<br>"Start the AC" | *"Sure! The AC is now on."* |
| **Turn OFF** | "Turn off the AC"<br>"Shut down the air conditioner"<br>"Switch off AC" | *"The AC has been switched off."* |
| **Set Temperature** | "Set AC temperature to 24 degrees"<br>"Set AC to 22"<br>"Make the AC 26 degrees" | *"The AC is now set to 24 degrees."* |
| **Adjust Temp** | "Make it cooler"<br>"Lower AC temperature"<br>"Make it warmer"<br>"Raise the AC" | *"The AC is now set to 23 degrees."* |

> [!NOTE]
> Out-of-range commands (e.g. *"Set AC to 14 degrees"* or *"Set AC to 35 degrees"*) are rejected safely:
> *"The AC temperature must be between 16 and 30 degrees Celsius."*

---

### E. OLED Cinema Smart TV (`tv-001`)
* **Hardware:** ESP32 Node 1 (Bedroom), 0.96" SSD1306 I2C OLED Display, Optical IR Receiver VS1838B on GPIO 14, IR Transmitter on GPIO 15, Tactile Button on GPIO 5.

| Action | English Commands | Expected Assistant Voice Reply |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the TV"<br>"Turn on television"<br>"Switch on TV" | *"Sure! The TV is now on."* |
| **Turn OFF** | "Turn off the TV"<br>"Switch off the television"<br>"TV off"<br>"TV is closed" | *"The TV has been switched off."* |

---

### F. Hall Normal Light (`light-001`)
* **Hardware:** ESP32 Node 2 (Hall & Kitchen), GPIO 32 (PWM / Relay LED Driver), Tactile Button on GPIO 21.

| Action | English Commands | Expected Assistant Voice Reply |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the hall light"<br>"Turn on living room light"<br>"Switch on hall light" | *"Sure! The hall light is now on."* |
| **Turn OFF** | "Turn off the hall light"<br>"Off hall light"<br>"Switch off living room light" | *"The hall light has been switched off."* |
| **Brightness** | "Set hall light brightness to 75%"<br>"Dim the hall light" | *"The hall light brightness is now 75 percent."* |

---

### G. Family Hub Refrigerator (`fridge-001`)
* **Hardware:** ESP32 Node 2 (Hall & Kitchen), GPIO 33 (Status Indicator / Relay Driver), Tactile Button on GPIO 22.
* **Safety Protection:** Because turning off a refrigerator can spoil food, EDITH prompts for explicit safety confirmation.

| Action | English Commands | Behavior / Confirmation Flow |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the refrigerator"<br>"Start the fridge" | Directly executes and confirms: *"Sure! The refrigerator is now on."* |
| **Turn OFF** | "Turn off the refrigerator"<br>"Switch off the fridge" | **Prompts for confirmation:**<br>*"Turning off the refrigerator can spoil food. Are you sure?"*<br>Say **"Yes"** $\rightarrow$ Turns off.<br>Say **"No"** $\rightarrow$ Cancelled. |

---

### H. EcoSilence Washing Machine (`washer-001`)
* **Hardware:** ESP32 Node 2 (Hall & Kitchen), TB6612FNG Driver Channel B (PWMB GPIO 4, BIN1 GPIO 16, BIN2 GPIO 17), Status Indicator on GPIO 25, Tactile Button on GPIO 23.
* **Safety Protection:** Prompts for safety confirmation on power-off to avoid interrupting active wash cycles.

| Action | English Commands | Behavior / Confirmation Flow |
| :--- | :--- | :--- |
| **Turn ON** | "Turn on the washing machine"<br>"Start the washer" | Directly executes and starts drum agitation: *"Sure! The washing machine is now on."* |
| **Turn OFF** | "Turn off the washing machine"<br>"Stop the washer" | **Prompts for confirmation:**<br>*"Turning off the washing machine will interrupt its cycle. Are you sure?"*<br>Say **"Yes"** $\rightarrow$ Stops motor and confirms.<br>Say **"No"** $\rightarrow$ Cancelled. |

---

## 3. Whole-Home & Bulk Commands

| Command | Intent | Safety Confirmation | Expected Assistant Voice Reply |
| :--- | :--- | :--- | :--- |
| **"Turn off all appliances"**<br>**"Turn off everything"** | Turns off all running appliances across Node 1 & Node 2 | **Yes** — Prompts: *"Are you sure you want to turn off all appliances?"* | Upon answering *"Yes"*: *"Done. 4 appliances have been switched off."* |
| **"Turn on all lights"** | Powers on every light (Hall, Bedroom, Bedside Lamp) | No confirmation needed | *"Done. The hall light, the bedside night lamp, and the bedroom light are now on."* |
| **"Turn off all lights"** | Powers off all lights in every room | No confirmation needed | *"Done. The lights have been switched off."* |
| **"Off the light"** | Targets whichever light is currently on; if both are on, prioritizes the primary room light | No confirmation needed | *"The bedroom light has been switched off."* |

---

## 4. Environmental Sensor Queries (DHT22)

The ambient climate sensor is wired to ESP32 Node 1 (Bedroom) on GPIO 27.

| Voice Query | Expected Voice Reply (Sensor Connected) | Expected Voice Reply (Sensor Disconnected) |
| :--- | :--- | :--- |
| **"What is the room temperature?"**<br>**"What is the temperature?"** | *"The current room temperature is 24.5 degrees Celsius."* | *"I don't have a reading from the room sensor yet."* |
| **"What is the humidity?"** | *"The current humidity is 52 percent."* | *"I don't have a reading from the room sensor yet."* |
| **"How is the room climate?"** | *"The room is 24.5 degrees Celsius with 52 percent humidity."* | *"I don't have a reading from the room sensor yet."* |

> [!IMPORTANT]
> **No Fake Data Guarantee:** When the physical DHT22 sensor is not plugged in, the firmware reports `null`. The voice assistant will never invent or guess temperature readings.

---

## 5. Hardware Connectivity & Status Queries

| Voice Query | Target | Expected Assistant Voice Reply |
| :--- | :--- | :--- |
| **"Is the ESP32 connected?"**<br>**"Is the board online?"** | Node 1 & Node 2 presence | *"Yes, your ESP32 is connected."*<br>*(If offline: "No, your ESP32 is currently disconnected.")* |
| **"Is the bedroom ESP32 online?"** | Specific Node (Node 1) | Checks Node 1 heartbeat and reports status. |
| **"What appliances are running?"**<br>**"What is currently on?"** | All appliances with `power: true` | *"These are running: the master ceiling fan and the hall normal light."*<br>*(If none: "Nothing is running right now.")* |
| **"Is the fan on?"**<br>**"Is the bedroom light on?"** | Single appliance state | *"The fan is on."* or *"The bedroom light is off."* |

---

## 6. Contextual Follow-ups & Conversational Flow

EDITH maintains short-term conversational session context (`ses`):

1. **Repetitive Action without Verb:**
   * User: *"Turn on the bedroom light."*
   * EDITH: *"Sure! The bedroom light is now on."*
   * User: *"And the fan."*
   * EDITH: *"Sure! The master ceiling fan is now on."* (automatically applies the prior action `turn on`).
2. **Relative Adjustments without Target:**
   * User: *"Set fan speed to 60%."*
   * EDITH: *"The fan speed is now 60 percent."*
   * User: *"Faster."*
   * EDITH: *"The fan speed is now 80 percent."*
3. **Safety Confirmations:**
   * Responding with *"yes"*, *"yeah"*, *"sure"*, *"confirm"* executes the pending action.
   * Responding with *"no"*, *"cancel"*, *"never mind"* immediately aborts the action.

---

## 7. Current Feature Summary & Roadmap

| Feature / Appliance Task | Web UI Dashboard | Physical Buttons | IR Remote | Voice Assistant |
| :--- | :--- :--- :--- :--- :--- :--- |
| **Light Power & Dimming** | ✅ | ✅ | — | ✅ |
| **Ceiling Fan Speed & Power** | ✅ | ✅ | — | ✅ |
| **AC Power & Temperature** | ✅ | ✅ | ✅ | ✅ |
| **TV Power (On / Off)** | ✅ | ✅ | ✅ | ✅ |
| **TV Channel Switch (1 to 5)** | ✅ | — | ✅ | ⏳ *In Roadmap* |
| **TV Volume & Mute** | ✅ | — | ✅ | ⏳ *In Roadmap* |
| **Refrigerator Power (Safety Confirmed)** | ✅ | ✅ | — | ✅ |
| **Washing Machine Agitation & Power** | ✅ | ✅ | — | ✅ |
| **DHT22 Temperature & Humidity** | ✅ | — | — | ✅ |
| **ESP32 Connection Status** | ✅ | — | — | ✅ |
| **Running Appliances Summary** | ✅ | — | — | ✅ |
| **Named Scene Triggering (e.g. Bedtime)** | ✅ | — | — | ⏳ *In Roadmap* |

---

## 8. Troubleshooting Voice Interaction

* **Assistant says *"Your ESP32 is currently disconnected"***:
  Verify both ESP32 Node 1 and Node 2 are powered on and connected to the same Wi-Fi / hotspot subnet as the backend server.
* **Assistant says *"I didn't catch that"***:
  Ensure your speech input clearly mentions an appliance type (light, fan, AC, TV, fridge, washer) or a room name (bedroom, hall, kitchen).
* **Assistant says *"I don't have a reading from the room sensor yet"***:
  Check that your DHT22 data pin is securely connected to **GPIO 27** on ESP32 Node 1 with 3.3V power and ground.
