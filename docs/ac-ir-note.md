# AC Infrared (IR) Temperature Encoding Limitation & Architecture Note

> **Status:** Architecture Design Note *(Needs hardware verification)*  
> **Target Node:** ESP32 Node 1 (`esp32/sketch/sketch.ino`)  
> **Appliance ID:** `ac-001` (Climate AC)

---

## 1. Problem Identification
In `handleAcCommand()` within `esp32/sketch/sketch.ino`, commanded states (`acPower`, `acTargetTemp`) are received over MQTT/HTTP. However, when triggering physical AC transmission via `transmitSavedSignal()`, the firmware currently replays a single static recorded raw signal buffer (default capture `DAIKIN176`). 

As a result:
- While internal device state reflects the target temperature (e.g. 22°C or 26°C), the actual infrared waveform blasted through `PIN_IR_TX_AC` (GPIO 19) does not dynamically encode changes to the temperature, mode, or fan speed bits.
- To maintain honesty in reported telemetry, the firmware explicitly sets `"irEncodesTemperature": false` in its state reports and emits a diagnostic warning log on serial.

---

## 2. Recommended Permanent Fixes

### Option A: Protocol Frame Generation with `IRremoteESP8266` (Recommended)
Air conditioner remotes do not send single button codes; they transmit comprehensive state packets (often 128 to 300+ bits) containing power state, target temperature, operating mode, fan speed, swing position, and a checksum in each transmission.

Using the `IRremoteESP8266` library:
```cpp
#include <ir_Daikin.h>

// Instantiate dedicated Daikin protocol transmitter on GPIO 19
IRDaikin176 acSender(PIN_IR_TX_AC);

void setupAcIr() {
    acSender.begin();
}

void blastAcState(bool power, int targetTemp, const char* mode, const char* fanSpeed) {
    acSender.setPower(power);
    acSender.setTemp(constrain(targetTemp, 16, 30));
    
    if (strcmp(mode, "cool") == 0) acSender.setMode(kDaikinCool);
    else if (strcmp(mode, "heat") == 0) acSender.setMode(kDaikinHeat);
    else acSender.setMode(kDaikinAuto);
    
    acSender.setFan(kDaikinFanAuto);
    acSender.send();
}
```

### Option B: Multi-Code Learned Slot Architecture
If the appliance uses an unsupported proprietary protocol:
1. Maintain an array of learned signal slots for standard temperatures (e.g., 18°C through 28°C in 1°C increments, plus Power OFF).
2. During learning mode, record each discrete frame and index by temperature.
3. In `handleAcCommand()`, select and blast the slot corresponding to `acTargetTemp`.

---

## 3. Hardware Verification Checklist
- [ ] Connect VS1838B IR receiver or logic analyzer to output of `PIN_IR_TX_AC` (GPIO 19).
- [ ] Verify carrier frequency modulation at 38 kHz.
- [ ] Measure pulse timings for Daikin 176-bit protocol frame across temperature adjustments (18°C, 22°C, 26°C).
- [ ] Confirm target physical Daikin/split AC unit responds with confirmation beep and matching display setting.
