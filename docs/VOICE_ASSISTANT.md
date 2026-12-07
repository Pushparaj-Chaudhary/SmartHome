# EDITH Voice Assistant - Mobile & Network Setup Guide

This guide explains how to use EDITH Voice Assistant across your local network and mobile devices.

---

## 1. Why Does the Browser Block the Microphone on Mobile?

When accessing the dashboard from your laptop (`http://localhost:3000`), the browser allows microphone access because `localhost` is recognized as a **Secure Context**.

However, when you access the dashboard from a phone or other device via IP address (such as `http://192.168.137.1:3000` over a mobile hotspot or Wi-Fi):
* Modern mobile browsers (Google Chrome on Android, Safari on iOS) **block microphone access (`navigator.mediaDevices.getUserMedia`) on unencrypted HTTP IP addresses** to protect user privacy.
* The rest of the dashboard (switches, buttons, sensors, live telemetry) works normally because standard HTTP requests do not require hardware media permissions.

---

## 2. Solutions to Enable Voice on Mobile

### Option A: The Fast Chrome Flag (Recommended for Android / Chrome)
If your phone is running Google Chrome:

1. Open **Google Chrome** on your mobile phone.
2. In the Chrome address bar, type:
   ```text
   chrome://flags
   ```
3. In the search box at the top, type:
   ```text
   unsafely-treat-insecure-origin-as-secure
   ```
4. Find the flag **"Insecure origins treated as secure"**:
   - Change the dropdown from **Disabled** to **Enabled**.
   - In the text box below it, enter your dashboard URL:
     ```text
     http://192.168.137.1:3000
     ```
5. Tap the blue **Relaunch** button at the bottom of Chrome.
6. Open your dashboard again:
   ```text
   http://192.168.137.1:3000/assistant
   ```
7. Tap the microphone icon and tap **Allow** when prompted for microphone permission.

---

### Option B: Use the Built-in Text & Quick Commands (Instant / No Setup)
Even if microphone permission is blocked by the browser, you can still control all voice features:
* Use the text bar at the bottom: *"Or type a command, e.g. 'turn on bedroom light'"*.
* Tap any of the quick action pills: *"Turn on the light"*, *"Turn off the fan"*, *"What is the temperature?"*.
* The backend will process the text through the natural language intent parser, execute the command via ESP32, and respond via TTS.

---

### Option C: Run Frontend with HTTPS (Vite SSL)
To enable HTTPS across all devices without browser flags:

1. In the `frontend` folder, install the basic SSL plugin:
   ```bash
   cd frontend
   npm install --save-dev @vitejs/plugin-basic-ssl
   ```
2. In `frontend/vite.config.js`:
   ```javascript
   import { defineConfig } from 'vite';
   import react from '@vitejs/plugin-react';
   import basicSsl from '@vitejs/plugin-basic-ssl';

   export default defineConfig({
     plugins: [react(), basicSsl()],
     server: {
       port: 3000,
       host: true,
       // ... proxy settings
     }
   });
   ```
3. Open `https://192.168.137.1:3000/assistant` on mobile and tap **Advanced -> Proceed to site**.

---

### Option D: Local HTTPS with mkcert (Trusted Certificates on Mobile)

To enable HTTPS with a valid certificate on your mobile phone without Chrome flags:

1. **Install mkcert and create the local Root CA on your laptop**:
   ```bash
   mkcert -install
   ```

2. **Generate certificate and private key in the backend certs folder**:
   ```bash
   mkcert -key-file backend/certs/192.168.137.1-key.pem -cert-file backend/certs/192.168.137.1.pem 192.168.137.1 localhost 127.0.0.1
   ```

3. **Configure `backend/.env`**:
   ```env
   HTTPS_KEY=./certs/192.168.137.1-key.pem
   HTTPS_CERT=./certs/192.168.137.1.pem
   ```

4. **Install the mkcert Root CA on your phone (Optional, removes browser warnings)**:
   - Locate the Root CA file on your laptop:
     ```bash
     mkcert -CAROOT
     ```
   - Send `rootCA.pem` to your phone (via USB, email, or messaging).
   - **On Android**: Open phone **Settings -> Security & Privacy -> More security settings -> Encryption & credentials -> Install a certificate -> CA certificate**, choose `rootCA.pem`, and confirm install.
   - **On iOS**: Open `rootCA.pem` in Safari, go to **Settings -> Profile Downloaded -> Install**, then go to **Settings -> General -> About -> Certificate Trust Settings** and turn on full trust for the mkcert CA.

5. **Open on Phone & Allow Microphone**:
   - Navigate to `https://192.168.137.1:3000` (or `https://192.168.137.1:5000` depending on port).
   - If you skipped step 4, tap **Advanced -> Proceed to 192.168.137.1 (unsafe)**.
   - Because the connection is served over HTTPS, the browser considers it a secure context (`window.isSecureContext === true`).
   - Tap the microphone button in the Voice Assistant and tap **Allow** when prompted. The "Microphone needs a secure page" warning will no longer appear.
