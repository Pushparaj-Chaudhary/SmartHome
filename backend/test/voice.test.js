import test from 'node:test';
import assert from 'node:assert/strict';
import './testSetup.js';
import { createVoiceService, resetVoiceSessions } from '../src/services/voice/voiceService.js';
import { parseCommand, normalizeText } from '../src/services/voice/intentParser.js';

const fixture = () => [
  { id: 'light-001', name: 'Living Room Chandelier', type: 'light', room: 'Living Room', reportedState: { power: true, brightness: 85 } },
  { id: 'fan-001', name: 'Master Ceiling Fan', type: 'fan', room: 'Living Room', features: { speedLevels: 5 }, reportedState: { power: true, speed: 65 } },
  { id: 'ac-001', name: 'Inverter Climate AC', type: 'ac', room: 'Living Room', features: { minTemp: 16, maxTemp: 30 }, reportedState: { power: false, targetTemperature: 22 } },
  { id: 'fridge-001', name: 'Family Hub Refrigerator', type: 'refrigerator', room: 'Kitchen', reportedState: { power: true } },
  { id: 'washer-001', name: 'EcoSilence Washing Machine', type: 'washing_machine', room: 'Kitchen', reportedState: { power: false } },
  { id: 'tv-001', name: 'OLED Cinema Smart TV', type: 'tv', room: 'Living Room', reportedState: { power: false } },
  { id: 'light-002', name: 'Bedside Night Lamp', type: 'light', room: 'Bedroom', reportedState: { power: false, brightness: 40 } }
];

const make = ({ online = true, confirm = () => ({ confirmed: true, via: 'http' }), climate = null, apps = fixture() } = {}) => {
  resetVoiceSessions();
  const calls = [];
  const state = { online };
  const svc = createVoiceService({
    listAppliances: async () => apps,
    sendAndConfirm: async (id, payload) => { calls.push({ id, payload }); return confirm(id, payload); },
    getPresence: () => ({ isOnline: state.online, via: state.online ? 'http' : 'none', lastSeen: state.online ? new Date().toISOString() : null, ageSeconds: state.online ? 1 : 999999 }),
    getClimate: () => climate
  });
  const say = (text, lang = 'en') => svc.handleCommand({ userId: 'u', sessionId: 's', text, lang });
  return { say, calls, state };
};

test('spec example: turn on the light is confirmed and spoken', async () => {
  const { say, calls } = make();
  const r = await say('Hey Aether, turn on the light.');
  assert.equal(r.status, 'ok');
  assert.equal(r.reply, 'Sure! The living room light is now on.');
  assert.deepEqual(calls, [{ id: 'light-001', payload: { power: true } }]);
  assert.equal(r.assumed, true);
});

test('spec example: turn off the fan', async () => {
  const { say } = make();
  assert.equal((await say('Turn off the fan.')).reply, 'The fan has been switched off.');
});

test('spec example: temperature uses the real reading', async () => {
  const { say } = make({ climate: { temperature: 28, humidity: 61, isStale: false, ageSeconds: 5, source: 'DHT22' } });
  assert.equal((await say('What is the temperature?')).reply, 'The current room temperature is 28 degrees Celsius.');
  assert.equal((await say('What is the humidity?')).reply, 'The current humidity is 61 percent.');
});

test('never invents sensor data: no reading, and stale readings are labelled', async () => {
  const none = make({ climate: null });
  assert.match((await none.say('what is the room temperature')).reply, /don't have a reading/);
  const stale = make({ climate: { temperature: 27.5, humidity: 50, isStale: true, ageSeconds: 300, source: 'DHT22' } });
  const r = await stale.say('what is the temperature');
  assert.match(r.reply, /27\.5 degrees Celsius, 5 minutes ago/);
  assert.match(r.reply, /out of date/);
});

test('spec example: ESP32 connected / disconnected', async () => {
  const a = make();
  assert.equal((await a.say('Is the ESP32 connected?')).reply, 'Yes, your ESP32 is connected.');
  const b = make({ online: false });
  assert.match((await b.say('Is the ESP32 connected?')).reply, /^No, your ESP32 is currently disconnected/);
});

test('spec example: disconnected ESP32 refuses commands and sends nothing', async () => {
  const { say, calls } = make({ online: false });
  const r = await say('turn on the light');
  assert.equal(r.status, 'failed');
  assert.equal(r.reply, 'Your ESP32 is currently disconnected. I cannot execute this command.');
  assert.equal(calls.length, 0);
});

test('an unconfirmed command is never announced as done', async () => {
  const { say } = make({ confirm: () => ({ confirmed: false, reason: 'timeout', via: 'none' }) });
  const r = await say('turn on the fan');
  assert.equal(r.status, 'failed');
  assert.doesNotMatch(r.reply, /is now on/);
  assert.match(r.reply, /did not confirm/);
});

test('turn off all appliances asks first and only runs after yes', async () => {
  const { say, calls } = make();
  const ask = await say('turn off all appliances');
  assert.equal(ask.status, 'needs_confirmation');
  assert.equal(ask.reply, 'Are you sure you want to turn off all appliances?');
  assert.equal(ask.expectsReply, true);
  assert.equal(calls.length, 0);
  const done = await say('yes');
  assert.equal(done.status, 'ok');
  assert.equal(calls.length, 3); // light-001, fan-001, fridge-001 are reported on
  assert.ok(calls.every((c) => c.payload.power === false));
  assert.match(done.reply, /3 appliances have been switched off/);
});

test('saying no cancels, and an unrelated sentence drops the question', async () => {
  const a = make();
  await a.say('turn off everything');
  const no = await a.say('no');
  assert.equal(no.status, 'cancelled');
  assert.equal(a.calls.length, 0);
  const b = make();
  await b.say('turn off everything');
  const other = await b.say('what is the humidity');
  assert.equal(b.calls.length, 0);
  assert.equal(other.status, 'info');
  assert.equal((await b.say('yes')).status, 'info'); // nothing pending any more
});

test('refrigerator off needs confirmation', async () => {
  const { say, calls } = make();
  const r = await say('turn off the refrigerator');
  assert.equal(r.status, 'needs_confirmation');
  assert.match(r.reply, /spoil food/);
  assert.equal(calls.length, 0);
});

test('fan speed sets percent and implies the fan', async () => {
  const a = make();
  const r = await a.say('Set fan speed to 50 percent');
  assert.equal(r.reply, 'The fan speed is now 50 percent.');
  assert.deepEqual(a.calls[0], { id: 'fan-001', payload: { speed: 50, power: true } });
  const b = make();
  await b.say('set and speed to 50%'); // misheard "fan"
  assert.equal(b.calls[0].id, 'fan-001');
});

test('AC temperature range is enforced', async () => {
  const { say, calls } = make();
  assert.equal((await say('set the AC to 24 degrees')).reply, 'The AC is now set to 24 degrees.');
  const bad = await say('set the AC to 40 degrees');
  assert.match(bad.reply, /between 16 and 30/);
  assert.equal(calls.length, 1);
});

test('follow-ups use context: it, also, bare number, faster', async () => {
  const apps = fixture();
  const apply = (id, payload) => { const a = apps.find((x) => x.id === id); a.reportedState = { ...a.reportedState, ...payload }; return { confirmed: true, via: 'http' }; };
  const { say, calls } = make({ apps, confirm: apply });
  await say('turn on the fan');
  const off = await say('turn it off');
  assert.equal(off.reply, 'The fan has been switched off.');
  const also = await say('and the tv');
  assert.equal(calls[2].id, 'tv-001');
  assert.equal(calls[2].payload.power, false);
  assert.equal(also.status, 'ok');
  await say('set the fan speed to 40');
  const num = await say('make it 70');
  assert.deepEqual(calls[calls.length - 1], { id: 'fan-001', payload: { speed: 70, power: true } });
  assert.equal(num.status, 'ok');
  await say('faster');
  assert.equal(calls[calls.length - 1].payload.speed, 90);
});

test('room words choose between two lights; "all lights" needs no confirmation', async () => {
  const a = make();
  const r = await a.say('turn on the bedroom light');
  assert.equal(r.reply, 'Sure! The bedroom light is now on.');
  assert.equal(a.calls[0].id, 'light-002');
  const b = make();
  const all = await b.say('turn off all the lights');
  assert.equal(all.status, 'ok');
  assert.equal(b.calls.length, 2);
});

test('asks which device, then completes with "the fan"', async () => {
  const { say, calls } = make();
  const ask = await say('turn on');
  assert.equal(ask.reply, 'Which device should I turn on?');
  assert.equal(ask.expectsReply, true);
  const done = await say('the fan');
  assert.equal(done.status, 'ok');
  assert.equal(calls[0].id, 'fan-001');
});

test('partial success is reported honestly', async () => {
  const { say } = make({ confirm: (id) => (id === 'light-001' ? { confirmed: true, via: 'http' } : { confirmed: false, reason: 'timeout' }) });
  const r = await say('turn off all the lights');
  assert.equal(r.status, 'partial');
  assert.match(r.reply, /confirmed, but .* did not confirm/);
});

test('what is running only lists devices reported on, and refuses when offline', async () => {
  const on = make();
  const r = await on.say('What devices are currently running?');
  assert.match(r.reply, /the living room light, the fan and the refrigerator/);
  const off = make({ online: false });
  assert.match((await off.say('what is on')).reply, /can't confirm what is running/);
});

test('device state question does not send a command', async () => {
  const { say, calls } = make();
  assert.equal((await say('is the fan on?')).reply, 'The fan is on.');
  assert.equal(calls.length, 0);
});

test('SAFETY: a new command never counts as "yes" to a pending confirmation', async () => {
  for (const sentence of ['turn off the fan', 'switch off the tv', 'turn on the light', 'bedroom light off']) {
    const { say, calls } = make();
    const ask = await say('turn off everything');
    assert.equal(ask.status, 'needs_confirmation');
    const r = await say(sentence);
    assert.ok(calls.length <= 1, `"${sentence}" must not confirm turn-off-everything (calls: ${calls.length})`);
    assert.notEqual(r.status, 'needs_confirmation');
  }
});

test('TV power commands work and confirm in English', async () => {
  const { say, calls } = make();
  const onRes = await say('turn on the tv');
  assert.equal(onRes.status, 'ok');
  assert.match(onRes.reply, /The TV is now on/);
  assert.deepEqual(calls[0], { id: 'tv-001', payload: { power: true } });

  const offRes = await say('turn off the tv');
  assert.equal(offRes.status, 'ok');
  assert.match(offRes.reply, /The TV has been switched off/);
  assert.deepEqual(calls[1], { id: 'tv-001', payload: { power: false } });

  const closedRes = await say('TV is closed');
  assert.equal(closedRes.status, 'ok');
  assert.match(closedRes.reply, /The TV has been switched off/);
  assert.deepEqual(calls[2], { id: 'tv-001', payload: { power: false } });
});

test('missing appliance type is reported, never faked', async () => {
  const apps = fixture().filter((a) => a.type !== 'tv');
  const { say, calls } = make({ apps });
  const r = await say('turn on the television');
  assert.match(r.reply, /couldn't find a TV/);
  assert.equal(calls.length, 0);
});

test('two lights in bedroom: generic "light" picks normal light, "night lamp" / "lamp" picks night lamp', async () => {
  const bedroomApps = [
    { id: 'light-001', name: 'Hall Normal Light', type: 'light', room: 'Hall', reportedState: { power: false } },
    { id: 'light-002', name: 'Bedside Night Lamp', type: 'light', room: 'Bedroom', reportedState: { power: false } },
    { id: 'light-003', name: 'Bedroom Normal Light', type: 'light', room: 'Bedroom', reportedState: { power: false } }
  ];
  const { say, calls } = make({ apps: bedroomApps });

  // 1. Generic "turn on bedroom light" picks Bedroom Normal Light (light-003) and replies with "bedroom light"
  calls.length = 0;
  const r1 = await say('turn on bedroom light');
  assert.equal(r1.status, 'ok');
  assert.equal(calls[0].id, 'light-003');
  assert.equal(r1.reply, 'Sure! The bedroom light is now on.');

  // 2. "turn on the night lamp" explicitly picks Bedside Night Lamp (light-002) and replies with "night lamp"
  calls.length = 0;
  const r2 = await say('turn on the night lamp');
  assert.equal(r2.status, 'ok');
  assert.equal(calls[0].id, 'light-002');
  assert.equal(r2.reply, 'Sure! The night lamp is now on.');

  // 3. "turn on the lamp" explicitly picks Bedside Night Lamp (light-002) and replies with "night lamp"
  calls.length = 0;
  const r3 = await say('turn on the lamp');
  assert.equal(r3.status, 'ok');
  assert.equal(calls[0].id, 'light-002');
  assert.equal(r3.reply, 'Sure! The night lamp is now on.');

  // 4. "turn on normal light" picks light-003 and replies with "bedroom light"
  calls.length = 0;
  const r4 = await say('turn on normal light');
  assert.equal(r4.status, 'ok');
  assert.equal(calls[0].id, 'light-003');
  assert.equal(r4.reply, 'Sure! The bedroom light is now on.');

  // 5. Bare "Night lamp" turns on light-002 and replies with "night lamp"
  calls.length = 0;
  const r5 = await say('Night lamp');
  assert.equal(r5.status, 'ok');
  assert.equal(calls[0].id, 'light-002');
  assert.equal(r5.reply, 'Sure! The night lamp is now on.');

  // 6. "Switch off the night lamp." turns off light-002 and replies with "night lamp"
  calls.length = 0;
  const r6 = await say('Switch off the night lamp.');
  assert.equal(r6.status, 'ok');
  assert.equal(calls[0].id, 'light-002');
  assert.equal(r6.reply, 'The night lamp has been switched off.');
});

test('ASR tolerance: "hot light" and "highlight" recognize and control Hall Normal Light', async () => {
  const bedroomApps = [
    { id: 'light-001', name: 'Hall Normal Light', type: 'light', room: 'Hall', reportedState: { power: false } },
    { id: 'light-002', name: 'Bedside Night Lamp', type: 'light', room: 'Bedroom', reportedState: { power: false } },
    { id: 'light-003', name: 'Bedroom Normal Light', type: 'light', room: 'Bedroom', reportedState: { power: false } }
  ];
  const { say, calls } = make({ apps: bedroomApps });

  // 1. "switch on the hot light" turns on Hall Normal Light (light-001)
  calls.length = 0;
  const r1 = await say('switch on the hot light');
  assert.equal(r1.status, 'ok');
  assert.equal(calls[0].id, 'light-001');
  assert.equal(r1.reply, 'Sure! The hall light is now on.');

  // 2. Repeated transcription: "switch on the hot light switch on the hot light switch on the hot light"
  calls.length = 0;
  const r2 = await say('switch on the hot light switch on the hot light switch on the hot light');
  assert.equal(r2.status, 'ok');
  assert.equal(calls[0].id, 'light-001');
  assert.equal(r2.reply, 'Sure! The hall light is now on.');

  // 3. "Switch of the highlight" turns off Hall Normal Light (light-001)
  calls.length = 0;
  const r3 = await say('Switch of the highlight');
  assert.equal(r3.status, 'ok');
  assert.equal(calls[0].id, 'light-001');
  assert.equal(r3.reply, 'The hall light has been switched off.');

  // 4. "turn on hall light" turns on Hall Normal Light
  calls.length = 0;
  const r4 = await say('turn on hall light');
  assert.equal(r4.status, 'ok');
  assert.equal(calls[0].id, 'light-001');
  assert.equal(r4.reply, 'Sure! The hall light is now on.');
});

test('"off the light" turns off the light that is currently running or online', async () => {
  const allApps = [
    { id: 'light-001', name: 'Hall Normal Light', type: 'light', room: 'Hall', deviceId: 'esp32-node-02', reportedState: { power: false } },
    { id: 'light-002', name: 'Bedside Night Lamp', type: 'light', room: 'Bedroom', deviceId: 'esp32-node-01', reportedState: { power: false } },
    { id: 'light-003', name: 'Bedroom Normal Light', type: 'light', room: 'Bedroom', deviceId: 'esp32-node-01', reportedState: { power: true } }
  ];
  const { say, calls } = make({ apps: allApps });

  calls.length = 0;
  const r = await say('off the light');
  assert.equal(r.status, 'ok');
  assert.equal(calls[0].id, 'light-003');
  assert.equal(calls[0].payload.power, false);
});

test('handles ASR mishearing "off" as "of" (e.g. "of the bedroom light.")', async () => {
  const allApps = [
    { id: 'light-001', name: 'Bedroom Normal Light', type: 'light', room: 'Bedroom', deviceId: 'esp32-node-01', reportedState: { power: true } },
    { id: 'light-002', name: 'Living Room Light', type: 'light', room: 'Living Room', deviceId: 'esp32-node-02', reportedState: { power: false } },
    { id: 'fan-001', name: 'Bedroom Fan', type: 'fan', room: 'Bedroom', deviceId: 'esp32-node-01', reportedState: { power: true } }
  ];
  const { say, calls } = make({ apps: allApps });

  // 1. "of the bedroom light." must turn off, never on
  calls.length = 0;
  const r1 = await say('of the bedroom light.');
  assert.equal(r1.status, 'ok');
  assert.equal(calls[0].id, 'light-001');
  assert.equal(calls[0].payload.power, false);
  assert.equal(r1.reply, 'The bedroom light has been switched off.');

  // 2. "turn of the fan"
  calls.length = 0;
  const r2 = await say('turn of the fan');
  assert.equal(r2.status, 'ok');
  assert.equal(calls[0].id, 'fan-001');
  assert.equal(calls[0].payload.power, false);
  assert.equal(r2.reply, 'The fan has been switched off.');

  // 3. "bedroom light of"
  calls.length = 0;
  const r3 = await say('bedroom light of');
  assert.equal(r3.status, 'ok');
  assert.equal(calls[0].id, 'light-001');
  assert.equal(calls[0].payload.power, false);
});

test('parser: number words, misheard words, wake-word residue', () => {
  assert.equal(normalizeText('Set it to twenty five %'), 'set it to 25 percent');
  assert.equal(parseCommand('hey sir turn on the lite').type, 'power');
  assert.equal(parseCommand('of the bedroom light.').action, 'off');
  assert.equal(parseCommand('turn of the light').action, 'off');
  assert.equal(parseCommand('turn on the light of the bedroom').action, 'on');
  assert.equal(parseCommand('what is the temperature of the bedroom').type, 'query_climate');
  assert.equal(parseCommand('banana').type, 'unknown');
  assert.equal(parseCommand('').type, 'empty');
  assert.equal(normalizeText('Switch of the highlight'), 'switch off the hall light');
  assert.equal(normalizeText('switch on the hot light'), 'switch on the hall light');
});

test('bounded small talk: greetings, identity, courtesy, time, offtopic, and commands precedence', async () => {
  const { say, calls } = make({ climate: { temperature: 24, humidity: 55, isStale: false, ageSeconds: 10, source: 'DHT22' } });

  // 1. "hello"
  const rHello = await say('hello');
  assert.equal(rHello.status, 'info');
  assert.equal(rHello.expectsReply, true);
  assert.match(rHello.reply, /I'm Edith\. How can I help/);

  // 2. "hello edith how are you" (how_are_you wins over greeting)
  const rHow = await say('hello edith how are you');
  assert.equal(rHow.status, 'info');
  assert.equal(rHow.expectsReply, true);
  assert.equal(rHow.reply, "I'm doing great, thank you! What should I switch for you?");

  // 3. "thank you edith"
  const rThankEdith = await say('thank you edith');
  assert.equal(rThankEdith.status, 'info');
  assert.match(rThankEdith.reply, /welcome|help/i);

  // 4. "thanks"
  const rThanks = await say('thanks');
  assert.equal(rThanks.status, 'info');
  assert.match(rThanks.reply, /welcome|help/i);

  // 5. "good night"
  const rGoodNight = await say('good night');
  assert.equal(rGoodNight.status, 'info');
  assert.equal(rGoodNight.reply, "Goodbye! I'll keep an eye on your home.");

  // 6. "bye"
  const rBye = await say('bye');
  assert.equal(rBye.status, 'info');
  assert.equal(rBye.reply, "Goodbye! I'll keep an eye on your home.");

  // 7. "who are you"
  const rWho = await say('who are you');
  assert.equal(rWho.status, 'info');
  assert.equal(rWho.reply, "I'm Edith, your offline smart home assistant. I control your lights, fan, AC and TV, and tell you the room temperature.");

  // 8. "sorry"
  const rSorry = await say('sorry');
  assert.equal(rSorry.status, 'info');
  assert.equal(rSorry.reply, "No problem at all!");

  // 9. "ok"
  const rOk = await say('ok');
  assert.equal(rOk.status, 'info');
  assert.equal(rOk.reply, "Thank you! Anything else for the house?");

  // 10. "what time is it"
  const rTime = await say('what time is it');
  assert.equal(rTime.status, 'info');
  assert.match(rTime.reply, /^It's \d{1,2}:\d{2}\s?(?:AM|PM)\.$/i);

  // 11. "tell me a joke" (offtopic)
  const rJoke = await say('tell me a joke');
  assert.equal(rJoke.status, 'info');
  assert.equal(rJoke.reply, 'That\'s outside what I can do offline. I\'m best at your home. Try "turn on the light" or "what is the temperature".');

  // Negative cases that MUST still be commands:
  // (a) "turn on the light"
  calls.length = 0;
  const rCmd1 = await say('turn on the light');
  assert.equal(rCmd1.status, 'ok');
  assert.equal(calls[0].payload.power, true);

  // (b) "thank you turn on the fan"
  calls.length = 0;
  const rCmd2 = await say('thank you turn on the fan');
  assert.equal(rCmd2.status, 'ok');
  assert.equal(calls[0].payload.power, true);

  // (c) "stop the fan"
  calls.length = 0;
  const rCmd3 = await say('stop the fan');
  assert.equal(rCmd3.status, 'ok');
  assert.equal(calls[0].payload.power, false);

  // (d) "ok turn off the AC"
  calls.length = 0;
  const rCmd4 = await say('ok turn off the AC');
  assert.equal(rCmd4.status, 'ok');
  assert.equal(calls[0].payload.power, false);

  // (e) "what is the temperature"
  const rCmd5 = await say('what is the temperature');
  assert.equal(rCmd5.status, 'info');
  assert.equal(rCmd5.reply, 'The current room temperature is 24 degrees Celsius.');

  // (f) "bye bye turn off all lights"
  calls.length = 0;
  const rCmd6 = await say('bye bye turn off all lights');
  assert.equal(rCmd6.status, 'ok');
  assert.ok(calls.some((c) => c.payload.power === false));

  // (g) "stop" alone still means cancel
  const rStop = await say('stop');
  assert.equal(rStop.status, 'cancelled');
  assert.equal(rStop.reply, "Okay, I've cancelled that.");

  // (h) "ok" during confirmation answers small talk without cancelling confirmation
  const ask = await say('turn off all appliances');
  assert.equal(ask.status, 'needs_confirmation');
  const ackPending = await say('ok');
  assert.equal(ackPending.status, 'info');
  assert.equal(ackPending.reply, "Thank you! Anything else for the house?");
  // Now confirm with yes
  calls.length = 0;
  const confirmed = await say('yes');
  assert.equal(confirmed.status, 'ok');
  assert.ok(calls.length > 0);
});
