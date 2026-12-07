/**
 * Rule-based intent parser for EDITH (English-only).
 *
 * It never talks to hardware. It turns a sentence into an intent object and the
 * voice service decides what is actually possible and confirmed.
 */
import * as L from './lexicon.js';

const EN_UNITS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
};
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

const lev = (a, b) => {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 1) return 2;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[m][n];
};

// Words worth correcting when the speech engine is one letter off ("lite" -> "light", "humidty" -> "humidity").
const FUZZY_TARGETS = [
  'light', 'lights', 'chandelier', 'television', 'refrigerator', 'temperature', 'humidity', 'brightness',
  'connected', 'disconnected', 'appliances', 'devices', 'running', 'speed', 'conditioner', 'everything', 'bedroom', 'kitchen', 'hall'
];

const combineEnglishNumbers = (tokens) => {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (own(EN_TENS, t)) {
      let v = EN_TENS[t];
      const next = tokens[i + 1];
      if (next && own(EN_UNITS, next) && EN_UNITS[next] >= 1 && EN_UNITS[next] <= 9) { v += EN_UNITS[next]; i++; }
      out.push(String(v));
    } else if (t === 'hundred') {
      if (out.length && (out[out.length - 1] === 'one' || out[out.length - 1] === 'a')) out.pop();
      out.push('100');
    } else if (t === 'one') {
      out.push(t); // stays a word: "the bedroom one", "which one"
    } else if (own(EN_UNITS, t)) {
      out.push(String(EN_UNITS[t]));
    } else {
      out.push(t);
    }
  }
  return out;
};

const PREP_PREV = new Set([
  'temperature', 'temp', 'humidity', 'status', 'state', 'reading', 'climate', 'weather',
  'percent', 'percentage', 'speed', 'brightness', 'condition', 'kind', 'sort', 'because',
  'instead', 'front', 'ahead', 'out'
]);

export const normalizeText = (input) => {
  let s = String(input ?? '').normalize('NFC').toLowerCase();
  s = s.replace(/%/g, ' percent ').replace(/°/g, ' degrees ');
  s = s.replace(/(\d)\.(\d)/g, '$1DOT$2');
  s = s.replace(/[^a-z0-9\s]/g, ' ');
  s = s.replace(/DOT/gi, '.');
  s = ` ${s.replace(/\s+/g, ' ').trim()} `;
  s = s.replace(/ a c /g, ' ac ').replace(/ t v /g, ' tv ').replace(/ per cent /g, ' percent ');
  s = s.replace(/ e s p ?-? ?32 /g, ' esp32 ').replace(/ esp ?-? ?32 /g, ' esp32 ').replace(/ e s p /g, ' esp ');

  // Fix common speech-recognition mishearing of "off" as "of" ("of the bedroom light", "turn of", etc.)
  s = s.replace(/ (turn|switch|shut|put|power|take|cut) of /g, ' $1 off ');
  s = s.replace(/^ (?:(please|can you|could you|would you|kindly|just|edith|aether) )?of (?!course )/g, (_m, p1) => (p1 ? ` ${p1} off ` : ' off '));
  s = s.replace(/ ([a-z0-9]+) of(?: (please|now|fast|quickly))? $/g, (match, prev, tail) => {
    if (PREP_PREV.has(prev)) return match;
    const end = tail ? ` ${tail} ` : ' ';
    return ` ${prev} off${end}`;
  });

  // Fix common speech-recognition mishearings of "hall light"
  s = s.replace(/ highlight /g, ' hall light ');
  s = s.replace(/ highlights /g, ' hall lights ');
  s = s.replace(/ high light /g, ' hall light ');
  s = s.replace(/ high lights /g, ' hall lights ');
  s = s.replace(/ hot light /g, ' hall light ');
  s = s.replace(/ hot lights /g, ' hall lights ');
  s = s.replace(/ hotlight /g, ' hall light ');
  s = s.replace(/ haul light /g, ' hall light ');
  s = s.replace(/ haul lights /g, ' hall lights ');
  s = s.replace(/ hole light /g, ' hall light ');
  s = s.replace(/ whole light /g, ' hall light ');
  s = s.replace(/ hol light /g, ' hall light ');
  s = s.replace(/ (turn|switch|shut|put|power|off|on) all light /g, ' $1 hall light ');
  s = s.replace(/ the all light /g, ' the hall light ');

  let tokens = s.trim().split(' ').filter(Boolean);
  tokens = combineEnglishNumbers(tokens);
  return tokens.join(' ');
};

const pad = (norm) => ` ${norm} `;
const hasWord = (p, w) => p.includes(` ${w} `);
const hasAny = (p, list) => list.some((w) => hasWord(p, w));
const firstNumber = (norm) => {
  const cleaned = norm.replace(/esp32/g, 'esp');
  const m = cleaned.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
};

const correctTokens = (norm) => {
  const known = new Set();
  Object.values(L).forEach((v) => {
    if (Array.isArray(v)) v.forEach((w) => known.add(w));
    else if (v && typeof v === 'object') Object.values(v).forEach((arr) => Array.isArray(arr) && arr.forEach((w) => known.add(w)));
  });
  return norm.split(' ').map((tok) => {
    if (tok.length < 5 || !/^[a-z]+$/.test(tok) || known.has(tok)) return tok;
    const hit = FUZZY_TARGETS.find((t) => Math.abs(t.length - tok.length) <= 1 && lev(tok, t) <= 1);
    return hit || tok;
  }).join(' ');
};

export const canonicalType = (dbType) => L.TYPE_ALIASES[String(dbType || '').toLowerCase()] || String(dbType || '').toLowerCase();

const detectTypes = (p) => Object.keys(L.DEVICE_TYPES).filter((t) => hasAny(p, L.DEVICE_TYPES[t]));

const roomTable = (appliances) => {
  const table = new Map();
  Object.entries(L.ROOM_ALIASES).forEach(([room, aliases]) => table.set(room, new Set(aliases)));
  appliances.forEach((a) => {
    if (!a.room) return;
    const key = String(a.room).toLowerCase();
    if (!table.has(key)) table.set(key, new Set());
    table.get(key).add(key);
  });
  return table;
};

const detectRooms = (p, appliances) => {
  const found = [];
  roomTable(appliances).forEach((aliases, room) => {
    if ([...aliases].some((alias) => hasWord(p, alias))) found.push(room);
  });
  return found;
};

const NAME_STOP = new Set(['the', 'a', 'an', 'smart', 'room', 'family', 'hub', 'of', 'and', 'with', 'in']);

const BASE_TYPE_STOP = new Set([
  'light', 'lights', 'lite', 'lighting', 'fan', 'fans', 'ac', 'tv', 'television', 'fridge', 'refrigerator', 'washer', 'washing', 'machine'
]);

const TOKEN_SYNONYMS = {
  night: ['night'],
  bedside: ['bedside'],
  lamp: ['lamp', 'lamps'],
  normal: ['normal'],
  main: ['main'],
  chandelier: ['chandelier']
};

const detectNames = (p, appliances) => {
  const roomWords = new Set([...roomTable(appliances).values()].flatMap((s) => [...s]).flatMap((w) => w.split(' ')));
  const ids = [];
  appliances.forEach((a) => {
    const tokens = String(a.name || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
      .filter((t) => t.length > 2 && !NAME_STOP.has(t) && !BASE_TYPE_STOP.has(t) && !roomWords.has(t));
    const matched = tokens.some((t) => {
      // In "good night", "night" is part of the farewell greeting, not the night lamp name
      if (t === 'night' && hasWord(p, 'good night') && !hasAny(p, ['lamp', 'light', 'bedside'])) {
        return false;
      }
      return hasWord(p, t) || (TOKEN_SYNONYMS[t] && hasAny(p, TOKEN_SYNONYMS[t]));
    });
    if (matched) ids.push(a.id);
  });
  return ids;
};

/**
 * Returns 'yes', 'no' or null. Only short utterances count, and a sentence that names a device or an
 * on/off action is always a new command.
 */
export const parseConfirmation = (text) => {
  const norm = normalizeText(text);
  const tokens = norm.split(' ').filter(Boolean);
  if (!tokens.length || tokens.length > 5) return null;
  const p = pad(norm);
  if (detectTypes(p).length || hasAny(p, L.ON_WORDS) || hasAny(p, L.OFF_WORDS) || hasAny(p, L.GROUP_WORDS)) return null;
  if (hasAny(p, L.NO_WORDS)) return 'no';
  if (hasAny(p, L.YES_WORDS)) return 'yes';
  return null;
};

const levelKind = ({ types, speedHit, brightHit, tempHit, ctxType, phrase }) => {
  if (phrase === 'faster' || phrase === 'slower') return 'speed';
  if (phrase === 'brighter' || phrase === 'dimmer') return 'brightness';
  if (phrase === 'warmer' || phrase === 'cooler') return 'temperature';
  if (types.includes('fan') || speedHit) return 'speed';
  if (types.includes('light') || brightHit) return 'brightness';
  if (types.includes('ac') || tempHit) return 'temperature';
  if (!types.length && ctxType) {
    if (ctxType === 'fan') return 'speed';
    if (ctxType === 'light') return 'brightness';
    if (ctxType === 'ac') return 'temperature';
  }
  return null;
};

/**
 * @param {string} text recognized or typed sentence
 * @param {{appliances?: Array, context?: object}} opts
 * @returns {object} intent
 */
export const parseCommand = (text, { appliances = [], context = {} } = {}) => {
  const norm = correctTokens(normalizeText(text));
  const p = pad(norm);
  const tokens = norm.split(' ').filter(Boolean);
  const base = { raw: text, normalized: norm };
  if (!tokens.length) return { ...base, type: 'empty' };

  // "stop" or "cancel" alone is always cancel
  if (norm === 'stop' || norm === 'cancel') {
    return { ...base, type: 'cancel' };
  }

  const types = detectTypes(p);
  const rooms = detectRooms(p, appliances);
  const names = detectNames(p, appliances);
  const hasTarget = types.length > 0 || names.length > 0;
  const hasOff = hasAny(p, L.OFF_WORDS);
  const hasOn = !hasOff && hasAny(p, L.ON_WORDS);
  const group = hasAny(p, L.GROUP_WORDS);
  const generic = hasAny(p, L.GENERIC_THING_WORDS);
  const pronoun = hasAny(p, L.PRONOUNS);
  const commandVerb = hasAny(p, L.COMMAND_VERBS);
  const questionMarker = hasAny(p, L.QUESTION_MARKERS);
  const num = firstNumber(norm);
  const percent = hasAny(p, L.PERCENT_WORDS);
  const tempHit = hasAny(p, L.TEMPERATURE_WORDS);
  const humHit = hasAny(p, L.HUMIDITY_WORDS);
  const climateHit = hasAny(p, L.CLIMATE_WORDS);
  const speedHit = hasAny(p, L.SPEED_WORDS);
  const brightHit = hasAny(p, L.BRIGHTNESS_WORDS);
  const up = hasAny(p, L.UP_WORDS);
  const down = hasAny(p, L.DOWN_WORDS);
  const targets = { types, rooms, names, all: group, useContext: false };
  const shortUtterance = tokens.length <= 6;

  // 1. Small talk (only when nothing actionable/home-control is present)
  const isSmallTalkCandidate = !hasTarget && !hasOn && !hasOff && num === null && !tempHit && !humHit && !speedHit && !brightHit;
  if (isSmallTalkCandidate && tokens.length <= 8) {
    if (hasAny(p, L.THANKS_WORDS)) return { ...base, type: 'thanks' };
    if (hasAny(p, L.HELP_WORDS)) return { ...base, type: 'help' };
    if (hasAny(p, L.NO_WORDS)) return { ...base, type: 'cancel' };
    if (hasAny(p, L.GOODBYE_WORDS)) return { ...base, type: 'goodbye' };
    if (hasAny(p, L.HOW_ARE_YOU_WORDS)) return { ...base, type: 'how_are_you' };
    if (hasAny(p, L.WHO_ARE_YOU_WORDS)) return { ...base, type: 'who_are_you' };
    if (hasAny(p, L.SORRY_WORDS)) return { ...base, type: 'sorry' };
    if (hasAny(p, L.COMPLIMENT_WORDS)) return { ...base, type: 'compliment' };
    if (hasAny(p, L.ACK_WORDS) && !hasAny(p, L.GREETING_WORDS) && !hasAny(p, L.COMPLIMENT_WORDS)) return { ...base, type: 'ack' };
    if (hasAny(p, L.TIME_WORDS)) {
      const asksDate = hasAny(p, ['date', 'day']);
      const asksTime = hasAny(p, ['time']);
      return { ...base, type: 'tell_time', asksDate, asksTime };
    }
    if (hasAny(p, L.GREETING_WORDS)) return { ...base, type: 'greeting' };
    if (hasAny(p, L.OFFTOPIC_HINT_WORDS)) return { ...base, type: 'offtopic' };
  }

  // 2. Is the ESP32 connected?
  const WEAK_CONN = ['working', 'status'];
  const strongConn = L.CONNECTION_WORDS.filter((w) => !WEAK_CONN.includes(w));
  const espHit = hasAny(p, L.ESP_WORDS);
  if ((hasAny(p, strongConn) && (espHit || !hasTarget)) || (hasAny(p, WEAK_CONN) && espHit && !hasTarget)) {
    return { ...base, type: 'query_connection' };
  }

  // 3. What devices are running?
  const whatHit = hasAny(p, L.WHAT_WORDS);
  const runHit = hasAny(p, L.RUNNING_WORDS);
  if (!hasTarget && !tempHit && !humHit && !climateHit && ((whatHit && runHit) || norm === 'status' || norm === 'summary')) {
    return { ...base, type: 'query_running', targets: { ...targets, all: false } };
  }

  // 4. Room climate (sensor)
  if (!hasTarget && num === null && !up && !down && (tempHit || humHit || climateHit)) {
    const metric = tempHit && humHit ? 'both' : tempHit ? 'temperature' : humHit ? 'humidity' : 'both';
    return { ...base, type: 'query_climate', metric };
  }

  // 5. "Is the fan on?" (state question, no imperative)
  if (types.length > 0 && questionMarker && !commandVerb && num === null) {
    return { ...base, type: 'query_device', targets };
  }

  // 6. Set / adjust a level (speed, brightness, AC temperature)
  const ctxType = context.lastType || null;
  const phrase = ['faster', 'slower', 'brighter', 'dimmer', 'warmer', 'cooler'].find((w) => hasWord(p, w)) || null;
  const kind = levelKind({ types, speedHit, brightHit, tempHit, ctxType, phrase });
  const presetKey = tokens.find((t) => own(L.LEVEL_PRESETS, t)) || null;

  if (kind && num !== null && !(kind === 'temperature' && !(types.includes('ac') || tempHit || (!types.length && ctxType === 'ac')))) {
    if (!hasTarget || types.length) {
      const unit = kind === 'temperature' ? 'degrees' : (kind === 'speed' && num <= 5 && !percent && num > 0 ? 'level' : 'percent');
      targets.useContext = !hasTarget;
      return { ...base, type: 'set_level', targets, level: { kind, value: num, unit }, alsoPower: hasOn };
    }
  }
  if (kind && presetKey && (kind === 'speed' || kind === 'brightness') && (speedHit || brightHit || types.length)) {
    targets.useContext = !hasTarget;
    return { ...base, type: 'set_level', targets, level: { kind, value: L.LEVEL_PRESETS[presetKey], unit: 'percent', preset: presetKey }, alsoPower: hasOn };
  }
  if (kind && (up || down || phrase) && !hasOff) {
    const direction = (up && !down) || phrase === 'faster' || phrase === 'brighter' || phrase === 'warmer' ? 1 : -1;
    targets.useContext = !hasTarget;
    return { ...base, type: 'adjust_level', targets, level: { kind, direction } };
  }

  // 7. Power on/off
  if (hasOn || hasOff) {
    const action = hasOff ? 'off' : 'on';
    if (hasTarget || group) {
      return { ...base, type: 'power', action, targets, wholeHome: group && !hasTarget && (generic || rooms.length === 0 || true) };
    }
    if (pronoun || tokens.length <= 2) {
      return { ...base, type: 'power', action, targets: { ...targets, useContext: true }, wholeHome: false };
    }
    return { ...base, type: 'power', action, targets, wholeHome: false, needsTarget: true };
  }

  // 8. Follow-ups without a verb ("the fan", "and the bedroom one", "70", "night lamp")
  if (num !== null && ctxType && tokens.length <= 4) {
    const k = levelKind({ types: [], speedHit: false, brightHit: false, tempHit: false, ctxType, phrase: null });
    if (k) {
      const unit = k === 'temperature' ? 'degrees' : 'percent';
      return { ...base, type: 'set_level', targets: { ...targets, useContext: true }, level: { kind: k, value: num, unit } };
    }
  }
  if ((hasTarget || rooms.length) && !questionMarker && tokens.length <= 6) {
    return { ...base, type: 'target_only', targets };
  }

  return { ...base, type: 'unknown' };
};
