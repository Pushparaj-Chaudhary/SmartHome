/**
 * EDITH voice lexicon: words and phrases in English.
 * Everything is lowercase. Phrases may contain spaces.
 *
 * Tip: when a word is misheard often by the speech engine, add it here.
 */

export const ON_WORDS = [
  'on', 'start', 'activate', 'enable', 'switch on', 'turn on', 'open', 'opened'
];

export const OFF_WORDS = [
  'off', 'stop', 'shut', 'disable', 'deactivate', 'switch off', 'turn off', 'shut down', 'put off', 'close', 'closed', 'closing'
];

// Imperative verbs: if present, the sentence is a command and not a question about state.
export const COMMAND_VERBS = [
  'turn', 'switch', 'set', 'make', 'put', 'start', 'stop', 'activate', 'deactivate', 'enable', 'disable', 'shut', 'close', 'closed', 'open', 'increase',
  'decrease', 'raise', 'lower', 'reduce', 'change', 'adjust', 'keep', 'dim', 'brighten', 'please'
];

export const QUESTION_MARKERS = [
  'is', 'are', 'was', 'does', 'do you', 'what', 'whats', 'which', 'how', 'tell', 'show', 'check', 'list'
];

export const DEVICE_TYPES = {
  light: [
    'light', 'lights', 'lite', 'lamp', 'lamps', 'bulb', 'bulbs', 'chandelier', 'lighting', 'tubelight'
  ],
  fan: [
    'fan', 'fans', 'fen', 'fun', 'phan'
  ],
  ac: [
    'ac', 'aircon', 'air conditioner', 'air conditioning', 'airconditioner', 'conditioner'
  ],
  tv: [
    'tv', 'television', 'telly', 'televison'
  ],
  fridge: [
    'fridge', 'refrigerator', 'freezer', 'fridges'
  ],
  washer: [
    'washing machine', 'washer', 'laundry', 'washing'
  ]
};

// Appliance type names used in the database -> canonical voice type
export const TYPE_ALIASES = {
  light: 'light', fan: 'fan', ac: 'ac', tv: 'tv',
  refrigerator: 'fridge', fridge: 'fridge',
  washing_machine: 'washer', 'washing-machine': 'washer', washer: 'washer'
};

// Default room aliases. Rooms stored in the database are also matched by their own name.
export const ROOM_ALIASES = {
  'living room': ['living room', 'livingroom', 'hall', 'haul', 'hol', 'hallway', 'lobby', 'lounge', 'drawing room'],
  hall: ['hall', 'haul', 'hol', 'hallway', 'lobby', 'living room', 'livingroom', 'lounge', 'drawing room'],
  bedroom: ['bedroom', 'bed room'],
  kitchen: ['kitchen']
};

export const GROUP_WORDS = [
  'all', 'everything', 'every', 'entire'
];

export const GENERIC_THING_WORDS = [
  'appliances', 'appliance', 'devices', 'device', 'things', 'equipment', 'everything'
];

export const PRONOUNS = [
  'it', 'that', 'this', 'them', 'those', 'these'
];

export const ALSO_WORDS = [
  'also', 'too', 'as well', 'and', 'then'
];

export const ESP_WORDS = ['esp32', 'esp', 'gateway', 'board', 'hardware', 'node', 'controller', 'microcontroller', 'device'];

export const CONNECTION_WORDS = [
  'connected', 'connection', 'online', 'offline', 'disconnected', 'alive', 'reachable', 'working', 'status'
];

export const RUNNING_WORDS = [
  'running', 'active', 'currently', 'on', 'working', 'switched on'
];

export const WHAT_WORDS = [
  'what', 'whats', 'which', 'list', 'show', 'tell'
];

export const TEMPERATURE_WORDS = [
  'temperature', 'temp', 'degrees', 'degree', 'celsius', 'hot', 'cold', 'warm'
];

export const HUMIDITY_WORDS = [
  'humidity', 'humid', 'moisture'
];

export const CLIMATE_WORDS = ['climate', 'room condition', 'weather', 'how is the room'];

export const SPEED_WORDS = ['speed', 'speeds', 'rpm', 'speedlevel'];

export const BRIGHTNESS_WORDS = [
  'brightness', 'bright', 'brighter', 'brighten', 'dim', 'dimmer', 'dimming', 'dimly'
];

export const PERCENT_WORDS = ['percent', 'percentage'];

export const LEVEL_PRESETS = {
  low: 30, medium: 65, mid: 65, high: 100, full: 100, maximum: 100, max: 100, minimum: 10, min: 10, half: 50
};

export const UP_WORDS = [
  'up', 'increase', 'raise', 'higher', 'more', 'faster', 'brighter', 'warmer', 'hotter', 'louder', 'brighten'
];

export const DOWN_WORDS = [
  'down', 'decrease', 'lower', 'reduce', 'less', 'slower', 'dimmer', 'cooler', 'colder', 'dim', 'softer'
];

export const YES_WORDS = [
  'yes', 'yeah', 'yep', 'yup', 'sure', 'confirm', 'confirmed', 'correct', 'do it', 'go ahead', 'proceed', 'affirmative', 'of course'
];

export const NO_WORDS = [
  'no', 'nope', 'nah', 'cancel', 'stop', 'never mind', 'nevermind', 'dont', "don't", 'do not', 'negative', 'abort'
];

export const GREETING_WORDS = [
  'hello', 'hi', 'hey', 'hii', 'good morning', 'good evening', 'good afternoon', 'good night',
  'hello edith', 'hey edith', 'hi edith',
  'hello edit', 'hey edit', 'hi edit',
  'hello eedit', 'hey eedit', 'hi eedit',
  'hello aether', 'hey aether', 'hi aether'
];

export const THANKS_WORDS = [
  'thanks', 'thank you', 'thank', 'thankyou',
  'thank you edith', 'thank you edit', 'thank you eedit', 'thank you aether',
  'thanks a lot', 'thank you so much'
];

export const HOW_ARE_YOU_WORDS = [
  'how are you', 'how are you doing', 'how do you do', "what's up", 'whats up', 'what s up',
  'how is it going', 'how are things', 'how is everything'
];

export const WHO_ARE_YOU_WORDS = [
  'who are you', 'what is your name', 'your name', 'introduce yourself', 'what are you'
];

export const GOODBYE_WORDS = [
  'bye', 'goodbye', 'see you', 'see you later', 'good night', 'bye bye', 'farewell'
];

export const SORRY_WORDS = [
  'sorry', 'my bad', 'apologies'
];

export const ACK_WORDS = [
  'ok', 'okay', 'great', 'nice', 'good', 'cool', 'awesome', 'perfect', 'alright'
];

export const COMPLIMENT_WORDS = [
  'good job', 'well done', 'you are smart', 'you are great', 'you are awesome', 'nice work'
];

export const TIME_WORDS = [
  'what time is it', 'current time', 'what is the time', 'what is the date', 'what day is it', "today's date", 'todays date', 'today s date'
];

export const OFFTOPIC_HINT_WORDS = [
  'weather', 'news', 'joke', 'song', 'music', 'movie', 'cricket', 'score', 'stock',
  'prime minister', 'calculate', 'translate', 'search', 'google', 'recipe'
];

export const HELP_WORDS = ['help', 'what can you do', 'what do you do', 'commands'];
export const MODIFIER_WORDS = [
  'night', 'lamp', 'lamps', 'bedside', 'normal', 'main', 'ceiling', 'desk', 'reading', 'accent'
];
