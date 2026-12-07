/**
 * EDITH voice service (English only).
 *
 * Turns a recognized sentence into real actions and a spoken reply.
 * Golden rules:
 *   - A device is only reported as changed when sendAndConfirm() says the ESP32 confirmed it.
 *   - Sensor values come only from the telemetry cache (real readings) and carry their age.
 *   - If the ESP32 is unreachable the assistant says so and does nothing.
 */
import { ApplianceRepo } from '../../models/repo.js';
import { sendAndConfirm as realSendAndConfirm } from '../controlConfirmation.js';
import { getLatestClimate } from '../telemetryCache.js';
import { getEspPresence } from '../devicePresence.js';
import { parseCommand, parseConfirmation, canonicalType } from './intentParser.js';
import { reply, deviceLabel, typeNoun, joinList, agoText, numText } from './replies.js';

const KIND_TYPE = { speed: 'fan', brightness: 'light', temperature: 'ac' };
const KIND_WHAT = { speed: 'speed control', brightness: 'brightness control', temperature: 'temperature control' };
const STEP = { speed: 20, brightness: 20, temperature: 1 };
const STATE_KEY = { speed: 'speed', brightness: 'brightness', temperature: 'targetTemperature' };

const SESSION_TTL_MS = 10 * 60 * 1000;
const PENDING_TTL_MS = 25 * 1000;
const AWAIT_TTL_MS = 30 * 1000;
const MAX_SESSIONS = 200;

const sessions = new Map();

const getSession = (key, now) => {
  for (const [k, s] of sessions) {
    if (now - s.touched > SESSION_TTL_MS) sessions.delete(k);
  }
  if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  let s = sessions.get(key);
  if (!s) {
    s = { lastIds: [], lastType: null, lastRoom: null, lastAction: null, pending: null, awaiting: null, lang: 'en', touched: now };
    sessions.set(key, s);
  }
  s.touched = now;
  return s;
};

export const resetVoiceSessions = () => sessions.clear();

const roomKey = (a) => String(a.room || '').toLowerCase();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isAuxiliaryLight = (a) => {
  const name = String(a.name || '').toLowerCase();
  return name.includes('night') || name.includes('bedside') || name.includes('lamp') || name.includes('accent') || name.includes('desk');
};

export const createVoiceService = (overrides = {}) => {
  const d = {
    listAppliances: ({ userId, userRole } = {}) =>
      userId && userId !== 'anon' && userRole !== 'admin'
        ? ApplianceRepo.find({ userId })
        : ApplianceRepo.find({}),
    sendAndConfirm: realSendAndConfirm,
    getClimate: (opts) => getLatestClimate(opts),
    getPresence: (deviceId) => getEspPresence(deviceId),
    now: () => Date.now(),
    ...overrides
  };

  const reachable = (targetList = null) => {
    if (Array.isArray(targetList) && targetList.length > 0) {
      return targetList.some((a) => {
        const devId = a.deviceId || 'esp32-node-01';
        return Boolean(d.getPresence(devId)?.isOnline);
      });
    }
    return Boolean(d.getPresence()?.isOnline);
  };

  const labelFor = (a, all, rawText = '') => {
    const type = canonicalType(a.type);
    const same = all.filter((x) => canonicalType(x.type) === type).length;
    const sameRoomAndType = all.filter(
      (x) => canonicalType(x.type) === type && String(x.room || '').toLowerCase() === String(a.room || '').toLowerCase()
    ).length;
    const isNight = Boolean(a.name && /night|lamp|bedside/i.test(a.name));
    const userSaidNightLamp = Boolean(rawText && /night|lamp|bedside/i.test(rawText));
    const userSaidBedroomLight = Boolean(rawText && /bedroom\s+light/i.test(rawText));

    let isNightLabel = false;
    if (isNight) {
      if (sameRoomAndType > 1) {
        // In a room with multiple lights (e.g. Bedside Night Lamp + Bedroom Normal Light),
        // Bedside Night Lamp is ALWAYS called "night lamp"
        isNightLabel = true;
      } else if (userSaidNightLamp) {
        isNightLabel = true;
      } else if (userSaidBedroomLight) {
        isNightLabel = false;
      } else {
        isNightLabel = true;
      }
    }

    return deviceLabel('en', {
      type,
      room: a.room,
      includeRoom: same > 1,
      id: a.id,
      name: a.name,
      isNight: isNightLabel
    });
  };

  /** Picks which appliances a sentence refers to. */
  const resolveTargets = (intent, appliances, ses, kind, action = null) => {
    const t = intent.targets || { types: [], rooms: [], names: [], all: false, useContext: false };
    const rooms = t.rooms || [];
    const inRooms = (a) => !rooms.length || rooms.includes(roomKey(a));
    let types = [...(t.types || [])];
    const missing = [];
    let list = [];
    let assumed = false;

    if (!types.length && !(t.names || []).length) {
      if (kind) {
        types = [KIND_TYPE[kind]];
        const ctxList = appliances.filter((a) => ses.lastIds.includes(a.id) && canonicalType(a.type) === KIND_TYPE[kind]);
        if (t.useContext && ctxList.length && !rooms.length) return { list: ctxList, missing, assumed };
      } else if (t.all) {
        return { list: appliances.filter(inRooms), missing, assumed, whole: true };
      } else if (t.useContext && ses.lastIds.length) {
        return { list: appliances.filter((a) => ses.lastIds.includes(a.id)), missing, assumed };
      } else if (rooms.length) {
        // If user named a room (e.g. "turn on the hall"), resolve to that room's appliances
        const roomAppls = appliances.filter(inRooms);
        if (roomAppls.length) return { list: roomAppls, missing, assumed };
        return { list: [], missing, assumed, needsTarget: true };
      } else {
        return { list: [], missing, assumed, needsTarget: true };
      }
    }

    for (const type of types) {
      let cands = appliances.filter((a) => canonicalType(a.type) === type && inRooms(a));
      if ((t.names || []).length) {
        const named = cands.filter((a) => t.names.includes(a.id));
        if (named.length) cands = named;
      }
      if (!cands.length) { missing.push(type); continue; }
      if (t.all || cands.length === 1) {
        list.push(...cands);
      } else {
        if (type === 'light' && !(t.names || []).length && cands.length > 1) {
          cands = [...cands].sort((a, b) => (isAuxiliaryLight(a) ? 1 : 0) - (isAuxiliaryLight(b) ? 1 : 0));
        }
        const pick = cands.find((a) => ses.lastIds.includes(a.id))
          || cands.find((a) => ses.lastRoom && roomKey(a) === ses.lastRoom)
          || (action === 'off' ? cands.find((a) => a.reportedState?.power === true) : null)
          || cands.find((a) => d.getPresence(a.deviceId || 'esp32-node-01')?.isOnline && (action !== 'off' || a.reportedState?.power !== false))
          || cands.find((a) => d.getPresence(a.deviceId || 'esp32-node-01')?.isOnline)
          || cands[0];
        list.push(pick);
        assumed = true;
      }
    }
    if (!types.length && (t.names || []).length) {
      list = appliances.filter((a) => t.names.includes(a.id) && inRooms(a));
    }
    const seen = new Set();
    list = list.filter((a) => (seen.has(a.id) ? false : seen.add(a.id)));
    return { list, missing, assumed };
  };

  const remember = (ses, list, action) => {
    if (list.length) {
      ses.lastIds = list.map((a) => a.id);
      ses.lastType = canonicalType(list[0].type);
      ses.lastRoom = roomKey(list[0]) || null;
    }
    if (action) ses.lastAction = action;
    ses.lang = 'en';
  };

  const out = ({ status, key, vars = {}, text, expectsReply = false, intent, results, assumed }) => ({
    success: true,
    status,
    reply: text ?? reply('en', key, vars),
    lang: 'en',
    expectsReply,
    intent: intent ? { type: intent.type, action: intent.action, metric: intent.metric, level: intent.level } : undefined,
    results,
    assumed: Boolean(assumed)
  });

  const summarize = (results) => results.map((r) => ({
    id: r.appliance.id, name: r.appliance.name, room: r.appliance.room,
    confirmed: r.confirmed, reason: r.reason, via: r.via
  }));

  const runCommands = async (list, payloadFor) => {
    const results = [];
    const offlineNodes = new Set();
    for (const a of list) {
      const devId = a.deviceId || 'esp32-node-01';
      if (offlineNodes.has(devId)) {
        results.push({ appliance: a, confirmed: false, reason: 'offline', via: 'none' });
        continue;
      }
      try {
        const r = await d.sendAndConfirm(a.id, payloadFor(a), { timeoutMs: 5000 });
        results.push({ appliance: a, confirmed: Boolean(r.confirmed), reason: r.reason || null, via: r.via || null });
        if (!r.confirmed && r.reason === 'offline') offlineNodes.add(devId);
      } catch (err) {
        results.push({ appliance: a, confirmed: false, reason: 'error', via: 'none' });
      }
    }
    return results;
  };

  const compose = (kind, results, appliances, { action, value, whole, rawText = '' }) => {
    const ok = results.filter((r) => r.confirmed);
    const bad = results.filter((r) => !r.confirmed);
    const labelsOf = (rs) => rs.map((r) => labelFor(r.appliance, appliances, rawText));

    if (!bad.length) {
      const labels = labelsOf(ok);
      let text;
      if (kind === 'power') {
        if (whole) text = reply('en', action === 'on' ? 'all_on' : 'all_off', { n: ok.length });
        else if (ok.length === 1) text = reply('en', action === 'on' ? 'power_on' : 'power_off', { dev: labels[0] });
        else text = reply('en', action === 'on' ? 'many_on' : 'many_off', { labels });
      } else if (kind === 'speed') text = reply('en', 'speed_set', { dev: labels[0], n: numText(value) });
      else if (kind === 'brightness') text = reply('en', 'brightness_set', { dev: labels[0], n: numText(value) });
      else text = reply('en', 'temp_set', { dev: labels[0], n: numText(value) });
      return { status: 'ok', text };
    }
    if (!ok.length) {
      if (bad.some((r) => r.reason === 'offline')) return { status: 'failed', text: reply('en', 'offline') };
      return { status: 'failed', text: reply('en', 'unconfirmed', { dev: joinList('en', labelsOf(bad)) }) };
    }
    return { status: 'partial', text: reply('en', 'partial', { ok: joinList('en', labelsOf(ok)), fail: joinList('en', labelsOf(bad)) }) };
  };

  const executePower = async ({ list, action, whole, appliances, ses, intent, assumed }) => {
    const results = await runCommands(list, (a) => {
      const isWasher = canonicalType(a.type) === 'washer';
      if (isWasher) {
        return action === 'on' ? { power: true, status: 'running' } : { power: false, status: 'idle' };
      }
      return { power: action === 'on' };
    });
    const { status, text } = compose('power', results, appliances, { action, whole, rawText: intent.raw });
    remember(ses, list, { type: 'power', action });
    return out({ status, text, intent, results: summarize(results), assumed });
  };

  const confirmKey = (action, list, whole) => {
    if (whole) return action === 'off' ? 'confirm_all_off' : 'confirm_all_on';
    if (action === 'off') {
      if (list.some((a) => canonicalType(a.type) === 'fridge')) return 'confirm_fridge_off';
      if (list.some((a) => canonicalType(a.type) === 'washer')) return 'confirm_washer_off';
    }
    return null;
  };

  const handlePower = async (intent, ctx) => {
    const { appliances, ses, now } = ctx;
    const action = intent.action;
    const res = intent.needsTarget ? { list: [], missing: [], needsTarget: true } : resolveTargets(intent, appliances, ses, null, action);

    if (res.needsTarget) {
      ses.awaiting = { action, expires: now + AWAIT_TTL_MS };
      return out({ status: 'info', key: `ask_target_${action}`, expectsReply: true, intent });
    }
    if (!res.list.length) {
      const type = res.missing[0];
      return out({ status: 'failed', key: 'not_found', vars: { type: typeNoun('en', type) }, intent });
    }
    if (!reachable(res.list)) return out({ status: 'failed', key: 'offline', intent });

    let list = res.list;
    const whole = Boolean(res.whole);
    if (whole) {
      list = list.filter((a) => (action === 'off' ? a.reportedState?.power !== false : a.reportedState?.power !== true));
      if (!list.length) return out({ status: 'info', key: action === 'off' ? 'all_off_none' : 'all_on_none', intent });
    }
    const ck = confirmKey(action, list, whole);
    if (ck) {
      ses.pending = { kind: 'power', action, ids: list.map((a) => a.id), whole, expires: now + PENDING_TTL_MS };
      return out({ status: 'needs_confirmation', key: ck, expectsReply: true, intent });
    }
    return executePower({ list, action, whole, appliances, ses, intent, assumed: res.assumed });
  };

  const handleLevel = async (intent, ctx) => {
    const { appliances, ses } = ctx;
    const { kind } = intent.level;
    const res = resolveTargets(intent, appliances, ses, kind);
    if (!res.list.length) {
      return out({ status: 'failed', key: 'not_found', vars: { type: typeNoun('en', res.missing[0] || KIND_TYPE[kind]) }, intent });
    }
    const wrong = res.list.find((a) => canonicalType(a.type) !== KIND_TYPE[kind]);
    if (wrong) {
      return out({ status: 'failed', key: 'unsupported', vars: { dev: labelFor(wrong, appliances, intent.raw), what: KIND_WHAT[kind] }, intent });
    }
    if (!reachable(res.list)) return out({ status: 'failed', key: 'offline', intent });

    const valueFor = (a) => {
      const feat = a.features || {};
      if (intent.type === 'set_level') {
        let v = intent.level.value;
        if (kind === 'speed' && intent.level.unit === 'level') v = (v * 100) / (feat.speedLevels || 5);
        return Math.round(v);
      }
      const cur = Number(a.reportedState?.[STATE_KEY[kind]] ?? (kind === 'temperature' ? a.reportedState?.temperature : undefined));
      if (!Number.isFinite(cur)) return null;
      return Math.round(cur + intent.level.direction * STEP[kind]);
    };

    const planned = [];
    for (const a of res.list) {
      let v = valueFor(a);
      if (v === null) return out({ status: 'failed', key: 'no_state', vars: { dev: labelFor(a, appliances, intent.raw) }, intent });
      const feat = a.features || {};
      if (kind === 'temperature') {
        const min = feat.minTemp ?? 16; const max = feat.maxTemp ?? 30;
        if (intent.type === 'adjust_level') v = clamp(v, min, max);
        else if (v < min || v > max) return out({ status: 'failed', key: 'range_temp', vars: { min, max }, intent });
      } else if (kind === 'speed') {
        if (intent.type === 'set_level' && (v < 0 || v > 100)) return out({ status: 'failed', key: 'range_speed', intent });
        if (intent.type === 'adjust_level') v = clamp(v, 1, 100);
      } else if (intent.type === 'set_level' && (v < 0 || v > 100)) {
        return out({ status: 'failed', key: 'range_brightness', intent });
      } else if (intent.type === 'adjust_level') {
        v = clamp(v, 1, 100);
      }
      planned.push({ a, v });
    }

    const payloadFor = (a) => {
      const { v } = planned.find((p) => p.a.id === a.id);
      if (kind === 'temperature') return { temperature: v, targetTemperature: v, power: true };
      if (v === 0) return { power: false };
      if (kind === 'speed') return { speed: v, power: true };
      return { brightness: v, power: true };
    };
    const results = await runCommands(res.list, payloadFor);
    const first = planned[0].v;
    const zero = first === 0 && kind !== 'temperature';
    const { status, text } = compose(zero ? 'power' : kind, results, appliances, { action: 'off', value: first, whole: false, rawText: intent.raw });
    remember(ses, res.list, { type: 'set_level', level: intent.level });
    return out({ status, text, intent, results: summarize(results), assumed: res.assumed });
  };

  const handleClimate = (intent) => {
    const reading = d.getClimate({ maxAgeMs: 120000 });
    const metric = intent.metric;
    const hasT = reading && Number.isFinite(reading.temperature);
    const hasH = reading && Number.isFinite(reading.humidity);
    const wantT = metric !== 'humidity';
    const wantH = metric !== 'temperature';
    if (!reading || (wantT && !wantH && !hasT) || (wantH && !wantT && !hasH) || (!hasT && !hasH)) {
      return out({ status: 'info', key: 'climate_none', intent });
    }
    const showT = wantT && hasT;
    const showH = wantH && hasH;
    const t = hasT ? numText(reading.temperature) : '';
    const h = hasH ? numText(reading.humidity) : '';
    const kind = showT && showH ? 'both' : showT ? 'temp' : 'hum';
    const key = `${reading.isStale ? 'stale' : 'climate'}_${kind}`;
    return out({
      status: 'info',
      text: reply('en', key, { t, h, ago: agoText('en', reading.ageSeconds) }),
      intent
    });
  };

  const handleConnection = (intent, ctx) => {
    const { appliances } = ctx;
    let targetDeviceId = null;
    const rooms = intent.targets?.rooms || [];
    if (rooms.length && appliances) {
      const match = appliances.find((a) => rooms.includes(String(a.room || '').toLowerCase()));
      if (match?.deviceId) targetDeviceId = match.deviceId;
    }
    const p = d.getPresence(targetDeviceId);
    if (p.isOnline) return out({ status: 'info', key: 'esp_connected', intent });
    if (p.lastSeen && p.ageSeconds < 86400) {
      return out({ status: 'info', key: 'esp_disconnected_seen', vars: { ago: agoText('en', p.ageSeconds) }, intent });
    }
    return out({ status: 'info', key: 'esp_disconnected', intent });
  };

  const handleRunning = (intent, ctx) => {
    const { appliances } = ctx;
    if (!reachable()) return out({ status: 'info', key: 'running_unknown', intent });
    const rooms = intent.targets?.rooms || [];
    const on = appliances.filter((a) => a.reportedState?.power === true && (!rooms.length || rooms.includes(roomKey(a))));
    if (!on.length) return out({ status: 'info', key: 'running_none', intent });
    return out({
      status: 'info', key: 'running_list', vars: { labels: on.map((a) => labelFor(a, appliances)) }, intent,
      results: on.map((a) => ({ id: a.id, name: a.name, room: a.room }))
    });
  };

  const handleDeviceState = (intent, ctx) => {
    const { appliances, ses } = ctx;
    const res = resolveTargets(intent, appliances, ses, null);
    if (!res.list.length) {
      return out({ status: 'failed', key: 'not_found', vars: { type: typeNoun('en', res.missing[0] || '') }, intent });
    }
    const online = reachable(res.list);
    const parts = res.list.map((a) => {
      const dev = labelFor(a, appliances, intent.raw);
      const power = a.reportedState?.power;
      if (!online || typeof power !== 'boolean') return reply('en', 'device_unknown', { dev });
      return reply('en', power ? 'device_on' : 'device_off', { dev });
    });
    remember(ses, res.list, null);
    return out({ status: 'info', text: parts.join(' '), intent });
  };

  /** "the fan", "and the bedroom one": repeat the last action (or finish a pending question) on new targets. */
  const handleTargetOnly = async (intent, ctx) => {
    const { ses, now } = ctx;
    const t = intent.targets;
    const types = t.types.length ? t.types : (ses.lastType ? [ses.lastType] : []);
    const merged = { ...t, types };
    if (ses.awaiting && ses.awaiting.expires > now) {
      const action = ses.awaiting.action;
      ses.awaiting = null;
      return handlePower({ type: 'power', action, targets: merged, wholeHome: false }, ctx);
    }
    if (ses.lastAction?.type === 'power' && types.length) {
      return handlePower({ type: 'power', action: ses.lastAction.action, targets: merged, wholeHome: false }, ctx);
    }
    if (ses.lastAction?.type === 'set_level' && types.length) {
      return handleLevel({ type: 'set_level', targets: merged, level: ses.lastAction.level }, ctx);
    }
    // Saying a device name ("night lamp", "the fan") without prior action defaults to turning it ON
    if (types.length || (t.names || []).length) {
      return handlePower({ type: 'power', action: 'on', targets: merged, wholeHome: false }, ctx);
    }
    return out({ status: 'unknown', key: 'unknown', intent });
  };

  const dispatch = async (intent, ctx) => {
    switch (intent.type) {
      case 'power': return handlePower(intent, ctx);
      case 'set_level':
      case 'adjust_level': return handleLevel(intent, ctx);
      case 'query_climate': return handleClimate(intent, ctx);
      case 'query_connection': return handleConnection(intent, ctx);
      case 'query_running': return handleRunning(intent, ctx);
      case 'query_device': return handleDeviceState(intent, ctx);
      case 'target_only': return handleTargetOnly(intent, ctx);
      case 'greeting': {
        const h = new Date(ctx.now || Date.now()).getHours();
        const tod = h < 12 ? 'morning' : (h < 17 ? 'afternoon' : 'evening');
        return out({ status: 'info', key: 'greeting', vars: { tod }, expectsReply: true, intent });
      }
      case 'how_are_you': return out({ status: 'info', key: 'how_are_you', expectsReply: true, intent });
      case 'who_are_you': return out({ status: 'info', key: 'who_are_you', intent });
      case 'goodbye': return out({ status: 'info', key: 'goodbye', intent });
      case 'sorry': return out({ status: 'info', key: 'sorry', intent });
      case 'compliment': return out({ status: 'info', key: 'compliment', intent });
      case 'ack': return out({ status: 'info', key: 'ack', intent });
      case 'tell_time': {
        const dObj = new Date(ctx.now || Date.now());
        const timeStr = dObj.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
        const dateStr = dObj.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
        let text;
        if (intent.asksDate && !intent.asksTime) {
          text = `Today is ${dateStr}.`;
        } else if (intent.asksDate && intent.asksTime) {
          text = `It's ${timeStr} on ${dateStr}.`;
        } else {
          text = `It's ${timeStr}.`;
        }
        return out({ status: 'info', key: 'tell_time', vars: { time: timeStr, date: dateStr }, text, intent });
      }
      case 'offtopic': return out({ status: 'info', key: 'offtopic', intent });
      case 'help': return out({ status: 'info', key: 'help', intent });
      case 'thanks': return out({ status: 'info', key: 'thanks', intent });
      case 'cancel': return out({ status: 'cancelled', key: 'cancelled', intent });
      case 'empty': return out({ status: 'unknown', text: '', intent });
      default: return out({ status: 'unknown', key: 'unknown', intent });
    }
  };

  /**
   * @param {{userId?: string, userRole?: string, sessionId?: string, text: string, lang?: string}} input
   */
  const handleCommand = async ({ userId = 'anon', userRole = 'user', sessionId = 'default', text = '', _lang = 'en' }) => {
    const now = d.now();
    const ses = getSession(`${userId}:${sessionId}`, now);
    const appliances = await d.listAppliances({ userId, userRole });
    const ctx = { lang: 'en', appliances, ses, now };

    // Confirmation step for sensitive actions
    if (ses.pending) {
      const pending = ses.pending;
      if (pending.expires > now) {
        const answer = parseConfirmation(text);
        if (answer === 'yes') {
          ses.pending = null;
          const list = appliances.filter((a) => pending.ids.includes(a.id));
          if (!reachable(list)) return out({ status: 'failed', key: 'offline' });
          return executePower({ list, action: pending.action, whole: pending.whole, appliances, ses, intent: { type: 'power', action: pending.action, raw: text } });
        }
        if (answer === 'no') {
          ses.pending = null;
          return out({ status: 'cancelled', key: 'cancelled' });
        }

        // Small talk answering must not cancel a pending confirmation
        const intent = parseCommand(text, { appliances, context: { lastType: ses.lastType } });
        const SMALL_TALK_TYPES = new Set([
          'greeting', 'how_are_you', 'who_are_you', 'goodbye', 'thanks', 'sorry', 'compliment', 'ack', 'tell_time', 'help', 'offtopic'
        ]);
        if (SMALL_TALK_TYPES.has(intent.type)) {
          return dispatch(intent, ctx);
        }

        // Anything else: the question is dropped and the sentence is handled as a new command.
        ses.pending = null;
        return dispatch(intent, ctx);
      } else {
        ses.pending = null;
      }
    }

    const intent = parseCommand(text, { appliances, context: { lastType: ses.lastType } });
    if (['unknown', 'empty'].includes(intent.type) && parseConfirmation(text) === 'yes') {
      return out({ status: 'info', key: 'nothing_to_confirm' });
    }
    return dispatch(intent, ctx);
  };

  return { handleCommand };
};

export const voiceService = createVoiceService();
