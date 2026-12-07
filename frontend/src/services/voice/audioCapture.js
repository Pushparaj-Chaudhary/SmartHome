/**
 * Microphone capture with simple voice-activity detection (VAD).
 * Records ONE spoken phrase at a time as 16 kHz, 16-bit mono PCM, ready to send to the backend.
 * Nothing is sent anywhere until a phrase has been detected.
 */

const TARGET_RATE = 16000;
const FRAME_SAMPLES = 512; // 32 ms at 16 kHz
const FRAME_MS = (FRAME_SAMPLES / TARGET_RATE) * 1000;
const PREROLL_FRAMES = 12; // keep ~380 ms before speech starts so the first word is not cut

const WORKLET_SOURCE = `
class EdithCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === 1024) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('edith-capture', EdithCapture);
`;

/** Tells the UI why the microphone cannot be used, before asking for permission. */
export const getMicSupport = () => {
  const hasApi = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const secure = typeof window !== 'undefined' && window.isSecureContext;
  return { hasApi, secure, ok: hasApi && secure };
};

export class AudioCapture {
  constructor({ onLevel, onSpeechStart, onUtterance, silenceMs = 800, maxMs = 12000, minSpeechMs = 200 } = {}) {
    this.onLevel = onLevel || (() => {});
    this.onSpeechStart = onSpeechStart || (() => {});
    this.onUtterance = onUtterance || (() => {});
    this.silenceMs = silenceMs;
    this.maxMs = maxMs;
    this.minSpeechMs = minSpeechMs;
    this.paused = true;
    this.running = false;
    this._resetVad();
    this.noiseFloor = 0.005;
    this.phase = 0; this.acc = 0; this.cnt = 0;
    this.frame = new Float32Array(FRAME_SAMPLES); this.frameN = 0;
    this.smoothLevel = 0; this.lastLevelAt = 0;
  }

  _resetVad() {
    this.state = 'silence';
    this.loud = 0;
    this.silentFrames = 0;
    this.preroll = [];
    this.speech = [];
  }

  async start() {
    if (this.running) return;
    const support = getMicSupport();
    if (!support.hasApi) { const e = new Error('This browser cannot access the microphone.'); e.code = 'no_api'; throw e; }
    if (!support.secure) { const e = new Error('The microphone needs a secure page (HTTPS or localhost).'); e.code = 'insecure'; throw e; }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch (err) {
      const e = new Error(err.message);
      e.code = err.name === 'NotAllowedError' || err.name === 'SecurityError' ? 'denied' : err.name === 'NotFoundError' ? 'no_device' : 'mic_error';
      throw e;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    await this.ctx.resume();
    this.inRate = this.ctx.sampleRate;
    this.ratio = this.inRate / TARGET_RATE;
    this.source = this.ctx.createMediaStreamSource(this.stream);

    let usedWorklet = false;
    if (this.ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'application/javascript' }));
        await this.ctx.audioWorklet.addModule(url);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        this.node = new AudioWorkletNode(this.ctx, 'edith-capture');
        this.node.port.onmessage = (e) => this._onAudio(e.data);
        this.source.connect(this.node);
        usedWorklet = true;
      } catch (err) {
        console.warn('[AudioCapture] AudioWorklet init failed, falling back to ScriptProcessor:', err);
        usedWorklet = false;
      }
    }
    if (!usedWorklet) {
      // Older browsers: ScriptProcessor still works everywhere.
      this.node = this.ctx.createScriptProcessor(2048, 1, 1);
      this.node.onaudioprocess = (e) => this._onAudio(new Float32Array(e.inputBuffer.getChannelData(0)));
      this.source.connect(this.node);
    }
    // The node must be connected to the destination for some browsers to keep running; output is silent.
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute);
    mute.connect(this.ctx.destination);
    this.running = true;
    console.log(`[AudioCapture] Mic started at ${this.inRate} Hz (target: 16000 Hz) using ${usedWorklet ? 'AudioWorklet' : 'ScriptProcessor'}`);
  }

  pause() { this.paused = true; this._resetVad(); this.frameN = 0; this.onLevel(0); }
  resume() { this.paused = false; this._resetVad(); this.frameN = 0; }

  async stop() {
    this.running = false;
    this.paused = true;
    try { this.node?.disconnect(); this.source?.disconnect(); } catch { /* ignore */ }
    this.stream?.getTracks().forEach((t) => t.stop());
    try { await this.ctx?.close(); } catch { /* ignore */ }
    this.stream = null; this.ctx = null; this.node = null; this.source = null;
    this.onLevel(0);
  }

  _onAudio(input) {
    if (this.paused || !this.running) return;
    // Box-filter downsample to 16 kHz
    for (let i = 0; i < input.length; i++) {
      this.acc += input[i]; this.cnt++; this.phase += 1;
      if (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        this.frame[this.frameN++] = this.acc / this.cnt;
        this.acc = 0; this.cnt = 0;
        if (this.frameN === FRAME_SAMPLES) { this._onFrame(this.frame.slice(0)); this.frameN = 0; }
      }
    }
  }

  _onFrame(frame) {
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    const thr = Math.max(0.007, this.noiseFloor * 2.0);

    const now = performance.now();
    this.smoothLevel = this.smoothLevel * 0.5 + Math.min(1, rms * 15) * 0.5;
    if (now - this.lastLevelAt > 50) { this.onLevel(this.smoothLevel); this.lastLevelAt = now; }

    if (this.state === 'silence') {
      if (rms < thr) this.noiseFloor = 0.96 * this.noiseFloor + 0.04 * Math.min(rms, 0.02);
      this.preroll.push(frame);
      if (this.preroll.length > PREROLL_FRAMES) this.preroll.shift();
      this.loud = rms > thr ? this.loud + 1 : 0;
      if (this.loud >= 2) {
        this.state = 'speech';
        this.speech = [...this.preroll];
        this.silentFrames = 0;
        console.log(`[AudioCapture] Speech detected (RMS: ${rms.toFixed(4)}, thr: ${thr.toFixed(4)})`);
        this.onSpeechStart();
      }
      return;
    }

    this.speech.push(frame);
    this.silentFrames = rms > thr * 0.7 ? 0 : this.silentFrames + 1;
    const totalMs = this.speech.length * FRAME_MS;
    if (this.silentFrames * FRAME_MS >= this.silenceMs || totalMs >= this.maxMs) this._finish();
  }

  _finish() {
    const keepTail = Math.min(this.silentFrames, 6);
    const frames = this.speech.slice(0, this.speech.length - this.silentFrames + keepTail);
    const totalMs = frames.length * FRAME_MS;
    this._resetVad();
    if (totalMs < this.minSpeechMs) {
      console.log(`[AudioCapture] Speech too brief (${totalMs.toFixed(0)} ms < ${this.minSpeechMs} ms), ignoring`);
      return;
    }
    const total = frames.length * FRAME_SAMPLES;
    const pcm = new Int16Array(total);

    // Compute peak amplitude for digital normalization
    let maxAmp = 0;
    for (const f of frames) {
      for (let i = 0; i < f.length; i++) {
        const abs = Math.abs(f[i]);
        if (abs > maxAmp) maxAmp = abs;
      }
    }

    // If speech is quiet, apply gentle gain boost up to 3.5x to ensure Whisper hears clearly
    const gain = maxAmp > 0.001 ? Math.min(3.5, 0.65 / maxAmp) : 1.0;
    let o = 0;
    for (const f of frames) {
      for (let i = 0; i < f.length; i++) {
        pcm[o++] = Math.max(-32768, Math.min(32767, Math.round(f[i] * gain * 32767)));
      }
    }
    console.log(`[AudioCapture] Utterance ready: ${totalMs.toFixed(0)} ms (${total} samples, peak: ${maxAmp.toFixed(3)}, gain: ${gain.toFixed(2)}x)`);
    this.onUtterance(pcm);
  }
}
