# EDITH Home Voice Processing Pipeline & Architecture

---

## 1. Overview
The EDITH Home (Embedded Device Intelligence & Technology Hub) voice subsystem provides offline, on-premise natural language control for smart home appliances using embedded ONNX speech models (`sherpa-onnx` with OpenAI Whisper and Piper neural TTS). The voice assistant is dedicated English-only.

```mermaid
flowchart LR
    Mic["Microphone Audio (16kHz PCM)"] --> ASR["Whisper ASR Engine (ONNX)"]
    ASR --> EnglishText["Normalized English Text"]
    EnglishText --> IntentParser["Rule-Based Intent Parser & Entity Matcher"]
    IntentParser --> Command["Appliance Action Dispatch (sendAndConfirm)"]
    Command --> TTS["Piper Neural TTS (English Voice Output)"]
```

---

## 2. English Speech Recognition & Intent Parsing Pipeline

In `backend/src/services/voice/asrService.js`:
* Whisper runs strictly in `transcribe` task mode with English language configuration (`language: 'en'`).
* Audio is decoded locally using embedded `sherpa-onnx` ONNX Whisper models (`base`, `small`, `tiny`, `base.en`, `small.en`, `tiny.en`).

### Intent Parsing & Command Dispatch
* **Spoken Commands:** English utterances are cleaned of background acoustic noise and non-speech tokens before passing to the rule-based intent parser (`intentParser.js`).
* **Hardware Confirmation:** All actionable commands go through `sendAndConfirm()`, reporting status only after ESP32 hardware acknowledgement.
* **Speech Synthesis (TTS):** Spoken output uses English Piper neural voices (`en_US-amy-low`, `en_US-ryan-low`).
