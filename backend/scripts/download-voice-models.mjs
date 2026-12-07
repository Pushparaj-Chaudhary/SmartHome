#!/usr/bin/env node
/**
 * Downloads the offline voice models for EDITH into backend/models/.
 * Needs internet ONE time. Afterwards the project runs fully offline.
 * You can also run this on any other PC and copy the backend/models folder.
 *
 *   node scripts/download-voice-models.mjs                       (speech recognition: base, voices: English)
 *   node scripts/download-voice-models.mjs --asr small --tts en
 *   node scripts/download-voice-models.mjs --tts all
 *   node scripts/download-voice-models.mjs --list                (show what is installed)
 *   node scripts/download-voice-models.mjs --print-urls          (for manual download)
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { MODELS_DIR, ASR_MODELS, TTS_VOICES, DEFAULT_ASR_MODEL, asrModelDir, ttsVoiceDir } from '../src/services/voice/voiceConfig.js';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const has = (name) => args.includes(`--${name}`);

const asrId = arg('asr', DEFAULT_ASR_MODEL);
const ttsLangs = ['en'];
const ttsIds = Object.keys(TTS_VOICES);

const installedAsr = (id) => fs.existsSync(asrModelDir(id)) && fs.readdirSync(asrModelDir(id)).some((f) => f.endsWith('tokens.txt'));
const installedTts = (id) => fs.existsSync(ttsVoiceDir(id)) && fs.readdirSync(ttsVoiceDir(id)).some((f) => f.endsWith('.onnx'));

if (has('list')) {
  console.log(`Models folder: ${MODELS_DIR}\n`);
  Object.keys(ASR_MODELS).forEach((id) => console.log(`  speech recognition ${id.padEnd(8)} ${installedAsr(id) ? 'installed' : '-'}`));
  Object.keys(TTS_VOICES).forEach((id) => console.log(`  voice ${id.padEnd(10)} ${installedTts(id) ? 'installed' : '-'}`));
  process.exit(0);
}

if (!ASR_MODELS[asrId]) { console.error(`Unknown --asr "${asrId}". Choose: ${Object.keys(ASR_MODELS).join(', ')}`); process.exit(1); }
if (!ttsIds.length) { console.error('No TTS voices configured.'); process.exit(1); }

if (has('print-urls')) {
  console.log(`# Speech recognition (extract into ${asrModelDir(asrId)})\n${ASR_MODELS[asrId].url}\n`);
  ttsIds.forEach((id) => console.log(`# Voice ${id} (extract into ${path.dirname(ttsVoiceDir(id))})\n${TTS_VOICES[id].url}`));
  process.exit(0);
}

const tarCheck = spawnSync('tar', ['--version'], { encoding: 'utf8' });
if (tarCheck.status !== 0) {
  console.error('The "tar" command was not found. Windows 10/11, macOS and Linux include it. Use --print-urls to download manually.');
  process.exit(1);
}

const download = async (url, dest) => {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}) for ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  let got = 0; let lastPct = -1;
  const body = Readable.fromWeb(res.body);
  body.on('data', (chunk) => {
    got += chunk.length;
    if (total) {
      const pct = Math.floor((got / total) * 100);
      if (pct !== lastPct && pct % 5 === 0) { process.stdout.write(`\r  ${pct}% (${Math.round(got / 1e6)} / ${Math.round(total / 1e6)} MB)`); lastPct = pct; }
    }
  });
  await pipeline(body, fs.createWriteStream(dest));
  process.stdout.write('\n');
};

const extract = (archive, intoDir) => {
  fs.mkdirSync(intoDir, { recursive: true });
  const r = spawnSync('tar', ['-xjf', archive, '-C', intoDir], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('Could not extract the archive (tar failed).');
};

const install = async (label, url, finalDir, tidy) => {
  if (fs.existsSync(finalDir) && fs.readdirSync(finalDir).length) { console.log(`✔ ${label}: already installed`); return; }
  console.log(`↓ ${label}`);
  const tmp = path.join(MODELS_DIR, '.tmp');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const archive = path.join(tmp, 'model.tar.bz2');
  await download(url, archive);
  console.log('  extracting…');
  extract(archive, tmp);
  fs.rmSync(archive);
  const inner = fs.readdirSync(tmp).find((n) => fs.statSync(path.join(tmp, n)).isDirectory());
  if (!inner) throw new Error('Unexpected archive layout.');
  fs.mkdirSync(path.dirname(finalDir), { recursive: true });
  fs.rmSync(finalDir, { recursive: true, force: true });
  fs.renameSync(path.join(tmp, inner), finalDir);
  if (tidy) tidy(finalDir);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`✔ ${label}: installed`);
};

// Keep only the smaller int8 files for speech recognition (saves hundreds of MB).
const tidyAsr = (dir) => {
  fs.readdirSync(dir).forEach((f) => {
    if ((f.endsWith('.onnx') && !f.includes('int8')) || f === 'test_wavs') fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  });
};

try {
  console.log(`Models folder: ${MODELS_DIR}\n`);
  await install(`Speech recognition "${asrId}" (~${ASR_MODELS[asrId].approxMb} MB)`, ASR_MODELS[asrId].url, asrModelDir(asrId), tidyAsr);
  for (const id of ttsIds) {
    await install(`Voice ${id} (~${TTS_VOICES[id].approxMb} MB)`, TTS_VOICES[id].url, ttsVoiceDir(id));
  }
  console.log('\nDone. Restart the backend, then open the Edith panel: it should show "Offline speech ready".');
} catch (err) {
  console.error(`\nFailed: ${err.message}`);
  console.error('Tip: run with --print-urls to download the files manually on another PC, then copy them into backend/models/.');
  process.exit(1);
}
