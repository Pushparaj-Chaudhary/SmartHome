/**
 * "Hey Edith" detection on top of the offline speech-to-text result (English-only).
 *
 * Whisper often mishears the name ("edit", "eedit", "edet", "edie", "eda"), so matching is deliberately forgiving.
 * - strong: the sentence starts with a greeting + something that sounds like "Edith", or just "Edith".
 * - weak:   the sentence starts with "hey" only ("hey, turn on the light"). The caller should only act on it
 *           when the rest is a valid command, so ordinary conversation does not trigger anything.
 */

const HEY = ['hey', 'hay', 'hi', 'hello', 'okay', 'ok'];

const EDITH = [
  'edith', 'edit', 'edet', 'eedit', 'eedith', 'edie', 'edee', 'edath', 'edis', 'ediss', 'eddie', 'eddy',
  'idas', 'eidas', 'eada', 'aida', 'edhit', 'edeeth', 'edeth',
  'aether', 'ether', 'either', 'eether', 'eather', 'eder', 'eda', 'edar', 'ada'
];

const lev = (a, b) => {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
};

const soundsLikeEdith = (w) => {
  if (!w) return false;
  if (EDITH.includes(w)) return true;
  return /^[a-z]+$/.test(w) && w.length >= 3 && (lev(w, 'edith') <= 2 || lev(w, 'aether') <= 2);
};

const tokenize = (text) => String(text || '').toLowerCase()
  .replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

/**
 * @returns {{matched: boolean, strong: boolean, command: string}}
 */
export const matchWake = (text) => {
  const tokens = tokenize(text);
  if (!tokens.length) return { matched: false, strong: false, command: '' };

  if (HEY.includes(tokens[0])) {
    if (soundsLikeEdith(tokens[1])) return { matched: true, strong: true, command: tokens.slice(2).join(' ') };
    // "hey" followed by something that is not the name: only a weak wake
    return { matched: true, strong: false, command: tokens.slice(1).join(' ') };
  }
  if (soundsLikeEdith(tokens[0]) && tokens[0] !== 'sir') {
    return { matched: true, strong: true, command: tokens.slice(1).join(' ') };
  }
  return { matched: false, strong: false, command: '' };
};

/** Removes a leading "hey edith" from a typed or spoken sentence (used outside wake mode). */
export const stripWake = (text) => {
  const m = matchWake(text);
  return m.matched && m.strong ? m.command : String(text || '').trim();
};
