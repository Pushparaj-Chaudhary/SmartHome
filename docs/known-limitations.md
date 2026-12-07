# EDITH Home System Known Limitations & Research Boundaries

This document catalogs technical constraints, trade-offs, and operational boundaries of the EDITH Home (Embedded Device Intelligence & Technology Hub) system as implemented for academic evaluation and IEEE paper review.

---

## 1. Local Network Transport Security (Plain HTTP & MQTT)
* **Status:** In offline and local LAN operation, communication between web clients, the backend server, and ESP32 microcontroller nodes operates over unencrypted HTTP (TCP port 5000/80) and standard MQTT (TCP port 1883) without Transport Layer Security (TLS).
* **Rationale:** Resource-constrained microcontrollers (ESP32 DevKit) encounter substantial RAM overhead and CPU cycle contention when maintaining multiple concurrent TLS handshakes alongside 38kHz IR sampling and PWM motor timers.
* **Mitigation / Research Boundary:** On public deployments, TLS is terminated at edge ingress (e.g., Vercel and Render HTTPS termination). On local LANs, pre-shared symmetric API keys (`X-Device-Key`) and MQTT client authentication credentials are required for all transactions.

---

## 2. HTTP Polling Bridge Topology
* **Status:** The HTTP bridge service (`backend/src/services/esp32LocalBridge.js`) only polls `esp32-node-01` (`ESP32_BEDROOM_01`) over HTTP (`http://192.168.4.1` / SoftAP).
* **Rationale:** Secondary nodes (such as `esp32-node-02` in Hall & Kitchen) rely strictly on the primary MQTT broker connection (`smarthome/esp32-node-02/...`) for telemetry and state updates rather than exposing separate HTTP micro-dashboards.

---

## 3. Language Support (English-Only Operation)
* **Status:** The voice assistant operates strictly in English for both offline speech recognition (ASR via Whisper models) and neural speech synthesis (Piper TTS).
* **Scope:** All Hindi and Nepali language processing, translation modes, and multilingual speech models have been completely removed to optimize local inference performance, reduce token latency, and guarantee deterministic intent parsing.

---

## 4. Energy Metrics Estimation Model (No Physical Current Sensor)
* **Status:** The system contains **no physical current transformers (CT sensors)**, shunt resistors, or ADE7758/ACS712 power monitor ICs on the AC mains.
* **Implementation:** Energy metrics (`todayKwh`, `monthKwh`, `estimatedBill`) are mathematical estimations derived from:
  $$\text{Energy (kWh)} = \int \frac{P_{\text{rated}}(t) \times \text{PowerState}(t)}{1000} \, dt$$
  where $P_{\text{rated}}$ represents the manufacturer rated wattage (`energyRating`) of each registered appliance, integrated over recorded on/off state transitions.
* **Boundary:** Idle vampire draw is estimated at a nominal 2W standby load per device. When no state transition history exists, the system returns `null` to ensure transparency and avoid fabricating telemetry.
