# 🏡 EDITH Home — Enterprise Full-Stack IoT Smart Home Automation System
> *(Embedded Device Intelligence & Technology Hub)*

> **A production-ready, cloud-connected IoT smart home ecosystem** featuring **React 18, Tailwind CSS, Node.js, Express, MongoDB, Socket.IO, MQTT (EMQX)**, and **ESP32 Microcontroller firmware** with dual-mode operational fallbacks, physical tactile overrides, and infrared (IR) learning.

[![React](https://img.shields.io/badge/Frontend-React%2018%20%7C%20Vite-61DAFB?logo=react)](https://react.dev)
[![Tailwind CSS](https://img.shields.io/badge/Styling-Tailwind%20CSS%203.4-38B2AC?logo=tailwind-css)](https://tailwindcss.com)
[![Node.js](https://img.shields.io/badge/Backend-Node.js%2020+-339933?logo=node.js)](https://nodejs.org)
[![Express](https://img.shields.io/badge/API-Express%204.21-000000?logo=express)](https://expressjs.com)
[![Socket.IO](https://img.shields.io/badge/Realtime-Socket.IO%204.8-010101?logo=socket.io)](https://socket.io)
[![MQTT](https://img.shields.io/badge/Protocol-MQTT%205%20%7C%20EMQX-660066?logo=mqtt)](https://www.emqx.com)
[![ESP32](https://img.shields.io/badge/Hardware-ESP32%20%7C%20C%2B%2B-E7352C?logo=espressif)](https://www.espressif.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

---

## 📑 Table of Contents
1. [Executive Summary & Resume Highlights](#-executive-summary--resume-highlights)
2. [System Architecture](#-system-architecture)
3. [Dual-Dashboard & Firmware Architecture Explained](#-dual-dashboard--firmware-architecture-explained)
4. [Hardware Specifications & Pinout Map](#-hardware-specifications--pinout-map)
5. [Cloud Hosting & Deployment Guide](#-cloud-hosting--deployment-guide)
   - [Deploy Frontend to Vercel](#step-1-deploy-frontend-to-vercel)
   - [Deploy Backend to Render](#step-2-deploy-backend-to-render)
   - [Connect ESP32 Hardware to Cloud](#step-3-connect-esp32-hardware-to-cloud)
6. [Flashing Physical ESP32 Hardware](#-flashing-physical-esp32-hardware)
7. [Local Development Quickstart](#-local-development-quickstart)
8. [Security Hardening & Threat Mitigation](#-security-hardening--threat-mitigation)
9. [REST API & WebSocket Documentation](#-rest-api--websocket-documentation)
10. [Voice Assistant Commands Reference](docs/voice-commands.md)
11. [Voice Pipeline Architecture](docs/voice-pipeline.md)

---

## 🎯 Executive Summary & Resume Highlights

This project demonstrates an end-to-end industrial IoT solution bridging physical microcontrollers with cloud microservices:

* **Bidirectional Distributed Telemetry**: Microsecond state synchronization between ESP32 hardware and web clients via EMQX MQTT broker and Socket.IO event streaming.
* **Dual-Tier Resilient Edge Computing**:
  * **Tier 1 (Cloud Web App)**: Scalable React SPA hosted on Vercel backed by Node.js on Render.
  * **Tier 2 (Edge Micro-Dashboard)**: Self-contained embedded HTTP server stored in ESP32 flash memory (`PROGMEM`) providing zero-dependency offline control over SoftAP (`http://192.168.4.1`).
* **Tactile Hardware Override**: Physical push buttons with sub-50ms software debouncing and edge detection, operating in parallel with cloud commands.
* **Signal Capture & IR Learning**: 38kHz demodulation engine to record, decode (NEC, Sony, raw), store, and blast infrared commands for legacy appliances.
* **Zero-Trust Security Baseline**: Dynamic CORS origin validation, Helmet HTTP security headers, rate limiting (`express-rate-limit`), bcrypt password hashing, and clean separation of environment secrets.

---

## 🏗️ System Architecture

```mermaid
graph TD
    subgraph Cloud Layer
        Vercel["React 18 Dashboard<br/>(Hosted on Vercel)"]
        Render["Node.js + Express API<br/>(Hosted on Render)"]
        Mongo[("MongoDB Atlas / In-Memory Fallback")]
        MQTTBroker["Cloud MQTT Broker<br/>(broker.emqx.io : 1883)"]
    end

    subgraph Edge Hardware & Physical Nodes
        ESPPhysical["Physical ESP32 Node<br/>(sketch.ino)"]
        SoftAP["SoftAP Hotspot (esp32)<br/>http://192.168.4.1 (PROGMEM UI)"]
        Sensors["DHT22 Sensor (GPIO 15)"]
        Buttons["Physical Buttons (Debounced)"]
        Actuators["LEDs, Fan PWM, Washer Motor, OLED, IR TX/RX"]
    end

    Vercel <-->|HTTPS REST & WebSockets| Render
    Render <-->|Mongoose ODM| Mongo
    Render <-->|MQTT Pub/Sub QOS 1| MQTTBroker

    MQTTBroker <-->|WiFi / MQTT| ESPPhysical

    ESPPhysical --- SoftAP
    ESPPhysical --> Actuators
    Buttons --> ESPPhysical
    Sensors --> ESPPhysical
```

---

## 🔄 Dual-Dashboard & Firmware Architecture Explained

To deliver both enterprise cloud monitoring and field-tested failover resilience, this repository maintains two distinct dashboards:

| Layer | Implementation | Purpose & Hosting | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Cloud Production Dashboard** | `frontend/` (React + Tailwind) | Hosted on **Vercel** | Multi-room controls, energy graphs, automated routines, virtual IR remotes, user authentication. |
| **Edge Micro-Dashboard** | `esp32/sketch/` (`INDEX_HTML` PROGMEM) | Hosted directly on **ESP32 Chip** (`http://192.168.4.1`) | Zero-cloud fallback portal running on local ESP32 Wi-Fi hotspot for initial provisioning and offline lab presentations. |
| **Physical Hardware Firmware** | `esp32/sketch/sketch.ino` | Flashed via **Arduino IDE** | Standalone `.ino` sketch containing SoftAP, hardware PWM dimmers, DC motor drivers, OLED display animations, button debouncers, DHT22, and MQTT stack. |

---

## 🔌 Hardware Specifications & Pinout Map

Physical hardware spans two ESP32 nodes (defined in [`esp32/sketch/sketch.ino`](esp32/sketch/sketch.ino) and [`esp32/sketch_node2_hall_kitchen/sketch_node2_hall_kitchen.ino`](esp32/sketch_node2_hall_kitchen/sketch_node2_hall_kitchen.ino)):

### Node 1 — Bedroom Suite (`esp32/sketch/sketch.ino`)
| Component | ESP32 GPIO | Direction | Function / Circuit |
| :--- | :---: | :---: | :--- |
| **Bedroom Normal Light** | **GPIO 32** | Output | 5kHz PWM Brightness Dimmer |
| **Bedside Night Lamp** | **GPIO 33** | Output | 5kHz PWM Warm LED Dimmer |
| **Climate AC LED** | **GPIO 25** | Output | Digital Status Indicator |
| **DHT22 Sensor** | **GPIO 27** | Bi-dir | Room Temperature & Humidity telemetry |
| **OLED SSD1306 & INA219** | **GPIO 21 / 22** | I2C | SDA (21), SCL (22) — Display & Fan DC Power (`0x40`) |
| **IR Receiver (VS1838B)** | **GPIO 14** | Input | 38kHz Demodulated Remote Signal Decoder |
| **IR Transmitter (AC / TV)** | **GPIO 19 / 15** | Output | 940nm Infrared Blasters (AC on 19, TV on 15) |
| **DC Fan Motor (TB6612 A)** | **GPIO 23 / 13** | Output | PWMA (23), AIN1 (13) |
| **Push Buttons** | **GPIO 4, 17, 16, 18, 5** | Input | Light (4), AC (17), Night Lamp (16), Fan (18), TV (5) (`INPUT_PULLUP`) |

### Node 2 — Hall & Kitchen (`esp32/sketch_node2_hall_kitchen/sketch_node2_hall_kitchen.ino`)
| Component | ESP32 GPIO | Direction | Function / Circuit |
| :--- | :---: | :---: | :--- |
| **Hall Normal Light** | **GPIO 32** | Output | 5kHz PWM / Relay Output |
| **Refrigerator LED** | **GPIO 33** | Output | Digital Status Indicator |
| **Washing Machine LED** | **GPIO 25** | Output | Digital Run Indicator |
| **Washer Drum Motor (TB6612 B)** | **GPIO 4, 16, 17** | Output | PWMB (4), BIN1 (16), BIN2 (17) |
| **INA219 Power Sensor** | **GPIO 26 / 27** | I2C | Dedicated Wire bus SDA (26), SCL (27) (`0x40`) |
| **Push Buttons** | **GPIO 21, 22, 23** | Input | Hall Light (21), Fridge (22), Washer (23) (`INPUT_PULLUP`) |

---

## 🌐 Cloud Hosting & Deployment Guide

Follow this guide to deploy your live portfolio link in under 10 minutes:

### Step 1: Deploy Frontend to Vercel
1. Push your project to GitHub.
2. Sign in to [Vercel](https://vercel.com) using your GitHub account.
3. Click **Add New → Project** and select your repository.
4. Set the build parameters:
   * **Framework Preset**: `Vite`
   * **Root Directory**: `frontend`
   * **Build Command**: `npm run build`
   * **Output Directory**: `dist`
5. Configure Environment Variables:
   * `VITE_API_URL`: `https://your-backend-app.onrender.com/api`
   * `VITE_BACKEND_URL`: `https://your-backend-app.onrender.com`
6. Click **Deploy**. Your dashboard will be live at `https://your-project.vercel.app`.

### Step 2: Deploy Backend to Render
1. Sign in to [Render](https://render.com).
2. Click **New + → Web Service** and select your GitHub repository.
3. Set the service parameters:
   * **Root Directory**: `backend`
   * **Runtime**: `Node`
   * **Build Command**: `npm install`
   * **Start Command**: `npm start`
4. Configure Environment Variables (the server enforces fail-fast validation on required secrets at startup):
   * `NODE_ENV`: `production`
   * `CLIENT_URL`: `https://your-project.vercel.app` *(Your Vercel domain)*
   * `ALLOW_VERCEL_PREVIEWS`: `true`
   * `MQTT_BROKER_URL`: `mqtt://broker.emqx.io:1883`
   * `JWT_SECRET`: *(A random 64-character secret string - REQUIRED)*
   * `MQTT_BACKEND_USER`: *(Backend MQTT username - REQUIRED)*
   * `MQTT_BACKEND_PASS`: *(Backend MQTT password - REQUIRED)*
   * `ESP32_API_KEY`: *(Shared HTTP device authentication key - REQUIRED)*
   * `MQTT_DEVICES`: *(Comma-separated node credentials e.g. esp32-node-01:secret1 - REQUIRED)*
   * `MONGODB_URI`: *(Your MongoDB Atlas connection URI, or leave empty to use the built-in resilient in-memory storage engine)*
5. Click **Create Web Service**. Note your public HTTPS URL (e.g. `https://your-backend-app.onrender.com`).

### Step 3: Connect ESP32 Hardware to Cloud
Copy [`esp32/secrets.h.example`](esp32/secrets.h.example) to `esp32/sketch/secrets.h` (and `esp32/sketch_node2_hall_kitchen/secrets.h` for Node 2) and configure your Wi-Fi, API key, and MQTT credentials:
```cpp
#define WIFI_SSID       "YourWiFiSSID"
#define WIFI_PASSWORD   "YourWiFiPassword"
#define API_KEY         "your_device_api_secret_key_change_me"
#define MQTT_USER       "esp32-node-01"
#define MQTT_PASS       "secret1"
```
In [`esp32/sketch/sketch.ino`](esp32/sketch/sketch.ino), point `MQTT_BROKER` to your broker host (`broker.emqx.io` for cloud, or your LAN/hotspot IP for offline mode), then flash the board. Once booted, the ESP32 connects to MQTT and your dashboard controls the physical hardware in real time!

---

## ⚡ Flashing Physical ESP32 Hardware

1. Open **Arduino IDE (v2.x)**.
2. In **Tools → Board**, select **ESP32 Dev Module** (or `DOIT ESP32 DEVKIT V1`).
3. Install the required libraries via **Tools → Manage Libraries**:
   * `ArduinoJson` (v7.x)
   * `PubSubClient` (v2.8)
   * `DHT sensor library` (v1.4.x)
   * `Adafruit Unified Sensor`
   * `Adafruit SSD1306` & `Adafruit GFX Library`
   * `Adafruit INA219`
   * `IRremoteESP8266` (v2.8.x)
4. Open [`esp32/sketch/sketch.ino`](esp32/sketch/sketch.ino) (and ensure `secrets.h` is in the same folder).
5. Plug the ESP32 into your computer via USB and select the corresponding **COM Port**.
6. Click **Upload**. *(If the console displays `Connecting........_____`, hold down the physical **BOOT** button on the ESP32 for 2 seconds until upload begins)*.
7. Open **Serial Monitor** at **115200 baud** to view IP assignments and diagnostics.

---

## 💻 Local Development Quickstart

### Prerequisites
* Node.js v18+ and npm v9+

### 1. Launch Backend
```bash
cd backend
npm install
npm run dev
```
Runs at `http://localhost:5000` (REST & WebSockets).

### 2. Launch Frontend
```bash
cd frontend
npm install
npm run dev
```
Runs at `http://localhost:3000`.

### 3. Initial Admin Setup
Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` and set `JWT_SECRET`, `MQTT_BACKEND_USER`, `MQTT_BACKEND_PASS`, `ESP32_API_KEY`, `MQTT_DEVICES`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` before starting the backend.

---

## 🛡️ Security Hardening & Threat Mitigation

| Security Domain | Mitigation Strategy | Implementation |
| :--- | :--- | :--- |
| **CORS Isolation** | Restricts cross-origin requests to configured origins and private LAN/localhost ranges. | [`backend/src/app.js`](backend/src/app.js) |
| **HTTP Headers** | Hardens headers using `helmet` (Clickjacking, MIME sniffing, HSTS). | `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })` |
| **Brute-Force Protection** | Rate limits `/api/auth/login` to 10 attempts per 15 minutes and `/api/auth/register` to 60 attempts per 15 minutes. | `express-rate-limit` on `/api/auth/*` |
| **Credential Safety** | Environment variables, `.env` files, `secrets.h`, and compile artifacts strictly gitignored. | [`.gitignore`](.gitignore) |
| **Password Storage** | Passwords cryptographically hashed using industry-standard `bcryptjs` with 10 salt rounds. | [`backend/src/controllers/authController.js`](backend/src/controllers/authController.js) |
| **Input Sanitization** | Strict email regex, trimmed strings, and bounded numerical parameters. | Validated in auth, appliance & automation controllers |
| **Firmware Safety** | Safe memory allocation, buffer bounds checking, constant-time API key auth, non-blocking timers (`millis()`). | [`esp32/sketch/sketch.ino`](esp32/sketch/sketch.ino) |

---

## 📡 REST API & WebSocket Documentation

### Core REST Endpoints
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | System health check (DB, MQTT, ESP32 status) |
| `POST` | `/api/auth/login` | Authenticate user & return signed JWT |
| `POST` | `/api/auth/register` | Register new account with hashed password |
| `GET` | `/api/appliances` | Retrieve all registered appliances and reported states |
| `POST` | `/api/appliances/:id/control` | Dispatch control payload to appliance & publish MQTT |
| `POST` | `/api/ir/:applianceId/learn` | Put ESP32 in IR capture mode |
| `POST` | `/api/ir/commands/:id/send` | Blast stored IR signal through transmitter |
| `GET` | `/api/sensors/energy/overview` | Fetch live wattage, 24h diurnal curve, and solar offset |

### WebSocket Real-Time Events
* `appliance:update`: Emitted whenever hardware state changes (via button, API, or MQTT).
* `sensor:reading`: Emitted with ambient temperature, humidity, or INA219 DC power readings.
* `room:climate`: Emitted with normalized room climate updates.
* `device:status`: Emitted when ESP32 node availability changes (online/offline).
* `ir:listening` / `ir:learned` / `ir:failed`: Emitted during IR signal capture cycles.

---

## 🎙️ Voice Assistant Documentation

* **Complete Voice Command Reference Guide**: See [`docs/voice-commands.md`](docs/voice-commands.md) for full appliance-by-appliance command tables, climate telemetry questions, and conversational follow-ups.
* **Architecture & Pipeline**: See [`docs/voice-pipeline.md`](docs/voice-pipeline.md) for details on embedded ONNX Whisper ASR, Piper neural TTS, and intent parsing.

---

## 📄 License
This project is licensed under the [MIT License](LICENSE).
