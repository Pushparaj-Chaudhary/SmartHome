/**
 * Spoken / written replies in English.
 */

export const SUPPORTED_LANGS = ['en'];
export const normalizeLang = () => 'en';

const TYPE_NOUNS = {
  en: { light: 'light', fan: 'fan', ac: 'AC', tv: 'TV', fridge: 'refrigerator', washer: 'washing machine' }
};

export const deviceLabel = (_lang, { type, room, includeRoom, isNight }) => {
  if (isNight) {
    return 'night lamp';
  }
  const roomKey = String(room || '').toLowerCase();
  const noun = TYPE_NOUNS.en[type] || type;
  if (!includeRoom || !roomKey) return noun;
  return `${roomKey} ${noun}`;
};

export const typeNoun = (_lang, type) => TYPE_NOUNS.en[type] || type;

export const joinList = (_lang, items) => {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
};

export const agoText = (_lang, seconds) => {
  const s = Math.max(1, Math.round(seconds));
  let n; let unit;
  if (s < 90) { n = s; unit = 'second'; }
  else if (s < 5400) { n = Math.round(s / 60); unit = 'minute'; }
  else { n = Math.round(s / 3600); unit = 'hour'; }
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
};

export const numText = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

const the = (_lang, labels) => labels.map((l) => `the ${l}`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

let thanksCounter = 0;
const THANKS_REPLIES = ["You're welcome!", 'Happy to help!'];
export const resetRepliesState = () => { thanksCounter = 0; };

const T = {
  en: {
    power_on: ({ dev }) => `Sure! The ${dev} is now on.`,
    power_off: ({ dev }) => `The ${dev} has been switched off.`,
    many_on: ({ labels }) => `Done. ${cap(joinList('en', the('en', labels)))} are now on.`,
    many_off: ({ labels }) => `Done. ${cap(joinList('en', the('en', labels)))} have been switched off.`,
    all_on: ({ n }) => `Done. ${n} appliance${n === 1 ? ' is' : 's are'} now on.`,
    all_off: ({ n }) => `Done. ${n} appliance${n === 1 ? ' has' : 's have'} been switched off.`,
    all_off_none: () => 'Nothing was running, so there is nothing to switch off.',
    all_on_none: () => 'Everything is already on.',
    speed_set: ({ dev, n }) => `The ${dev} speed is now ${n} percent.`,
    brightness_set: ({ dev, n }) => `The ${dev} brightness is now ${n} percent.`,
    temp_set: ({ dev, n }) => `The ${dev} is now set to ${n} degrees.`,
    partial: ({ ok, fail }) => `${cap(ok)} confirmed, but ${fail} did not confirm the command.`,
    offline: () => 'Your ESP32 is currently disconnected. I cannot execute this command.',
    unconfirmed: ({ dev }) => `I sent the command, but the ESP32 did not confirm it, so I can't say whether the ${dev} changed.`,
    unsupported: ({ dev, what }) => `The ${dev} does not support ${what}.`,
    range_speed: () => 'Fan speed must be between 1 and 100 percent.',
    range_brightness: () => 'Brightness must be between 0 and 100 percent.',
    range_temp: ({ min, max }) => `The AC temperature must be between ${min} and ${max} degrees.`,
    no_state: ({ dev }) => `I don't know the current setting of the ${dev}, so I can't raise or lower it. Please give me an exact value.`,
    climate_temp: ({ t }) => `The current room temperature is ${t} degrees Celsius.`,
    climate_hum: ({ h }) => `The current humidity is ${h} percent.`,
    climate_both: ({ t, h }) => `The room is ${t} degrees Celsius with ${h} percent humidity.`,
    climate_none: () => "I don't have a reading from the room sensor yet.",
    stale_temp: ({ t, ago }) => `The last temperature reading was ${t} degrees Celsius, ${ago} ago. It may be out of date.`,
    stale_hum: ({ h, ago }) => `The last humidity reading was ${h} percent, ${ago} ago. It may be out of date.`,
    stale_both: ({ t, h, ago }) => `The last reading was ${t} degrees Celsius and ${h} percent humidity, ${ago} ago. It may be out of date.`,
    esp_connected: () => 'Yes, your ESP32 is connected.',
    esp_disconnected: () => 'No, your ESP32 is currently disconnected.',
    esp_disconnected_seen: ({ ago }) => `No, your ESP32 is currently disconnected. I last heard from it ${ago} ago.`,
    running_list: ({ labels }) => `These are running: ${joinList('en', the('en', labels))}.`,
    running_none: () => 'Nothing is running right now.',
    running_unknown: () => "Your ESP32 is disconnected, so I can't confirm what is running.",
    device_on: ({ dev }) => `The ${dev} is on.`,
    device_off: ({ dev }) => `The ${dev} is off.`,
    device_unknown: ({ dev }) => `I can't confirm the state of the ${dev} right now.`,
    confirm_all_off: () => 'Are you sure you want to turn off all appliances?',
    confirm_all_on: () => 'Are you sure you want to turn on all appliances?',
    confirm_fridge_off: () => 'Turning off the refrigerator can spoil food. Are you sure?',
    confirm_washer_off: () => 'Turning off the washing machine will interrupt its cycle. Are you sure?',
    cancelled: () => "Okay, I've cancelled that.",
    nothing_to_confirm: () => 'There is nothing waiting for confirmation.',
    unknown: () => 'Sorry, I didn\'t understand that. Try "turn on the light" or "what is the temperature".',
    greeting: ({ tod } = {}) => (tod ? `Good ${tod}! I'm Edith. How can I help?` : "Hi! I'm Edith. How can I help?"),
    how_are_you: () => "I'm doing great, thank you! What should I switch for you?",
    who_are_you: () => "I'm Edith, your offline smart home assistant. I control your lights, fan, AC and TV, and tell you the room temperature.",
    goodbye: () => "Goodbye! I'll keep an eye on your home.",
    sorry: () => "No problem at all!",
    compliment: () => "Thank you! Anything else for the house?",
    ack: () => "Thank you! Anything else for the house?",
    tell_time: ({ time, date } = {}) => {
      if (time && date) return `It's ${time} on ${date}.`;
      if (time) return `It's ${time}.`;
      if (date) return `Today is ${date}.`;
      return "It's time.";
    },
    offtopic: () => 'That\'s outside what I can do offline. I\'m best at your home. Try "turn on the light" or "what is the temperature".',
    help: () => 'I can switch the light, fan, AC, TV and other appliances on or off, set fan speed, brightness and AC temperature, and tell you the room temperature and humidity.',
    thanks: () => {
      const r = THANKS_REPLIES[thanksCounter % THANKS_REPLIES.length];
      thanksCounter++;
      return r;
    },
    ask_target_on: () => 'Which device should I turn on?',
    ask_target_off: () => 'Which device should I turn off?',
    not_found: ({ type }) => `I couldn't find a ${type} in your home.`
  }
};

export const reply = (_lang, key, vars = {}) => {
  const fn = T.en[key];
  return fn ? fn(vars) : '';
};
