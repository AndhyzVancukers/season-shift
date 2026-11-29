// Every tuning number of Season Shift and its block palette, in one place. Lengths are in blocks,
// time in seconds. Each block's colours are keyed by season, so the island's greens and browns turn
// with the calendar without any textures.

export const STEP = 1 / 60;

/** One season lasts this long, then the island turns over. */
export const SEASON_SECONDS = 60;

export const WORLD = { size: 96, height: 48, sea: 15, chunk: 16 };

export const PLAYER = {
  half: 0.3,
  height: 1.75,
  eye: 1.62,
  walk: 5.2,
  sprint: 7.6,
  jump: 8.6,
  gravity: 26,
  reach: 6,
  health: 100,
  breath: 7,
};

export const AIR = 0;
export const TURF = 1;
export const LOAM = 2;
export const SLATE = 3;
export const ANCHOR = 4;
export const WATER = 5;
export const RIME = 6;
export const CANOPY = 7;
export const PILLAR = 8;
export const BLOOM = 9;
export const SEED = 10;
export const DRIFT = 11;
export const GRIT = 12;

const seasonal = (spring, summer, autumn, winter) => ({ spring, summer, autumn, winter });

/**
 * Each block: its name, whether it stops the player, whether it can be dug, how long that takes,
 * what it scores, and its colours. `top` is the face the player looks down on; `side` everything
 * else. Colours may be one string or one per season.
 */
export const BLOCKS = [
  { name: 'Air', solid: false, breakable: false },
  { name: 'Turf', solid: true, breakable: true, hardness: 0.3, score: 1, top: seasonal('#6fbf58', '#5aa843', '#a89245', '#e7eff5'), side: '#7d6343' },
  { name: 'Loam', solid: true, breakable: true, hardness: 0.3, score: 1, top: '#8b6541', side: '#7f5c3a' },
  { name: 'Slate', solid: true, breakable: true, hardness: 0.55, score: 2, top: '#8b93a1', side: '#7d8492' },
  { name: 'Anchor', solid: true, breakable: false, score: 0, top: '#31363f', side: '#2a2f37' },
  { name: 'Melt', solid: false, breakable: false, score: 0, top: '#3a9ed0', side: '#358fbe' },
  { name: 'Rime', solid: true, breakable: true, hardness: 0.2, score: 3, top: '#c9e8f5', side: '#a9d4e6' },
  { name: 'Canopy', solid: true, breakable: true, hardness: 0.18, score: 1, top: seasonal('#58b85a', '#3f9b46', '#e0863a', '#b9d3dc'), side: seasonal('#4aa14e', '#368640', '#c9762f', '#a5c2cc') },
  { name: 'Pillar', solid: true, breakable: true, hardness: 0.45, score: 2, top: '#8a5f3a', side: '#7a5233' },
  { name: 'Bloom', solid: true, breakable: true, hardness: 0.15, score: 6, top: '#f278bb', side: '#dc5aa1' },
  { name: 'Seed', solid: true, breakable: true, hardness: 0.4, score: 4, top: '#d9c25c', side: '#bfa747' },
  { name: 'Drift', solid: true, breakable: true, hardness: 0.15, score: 5, top: '#e85f28', side: '#c94a1c' },
  { name: 'Grit', solid: true, breakable: true, hardness: 0.25, score: 1, top: '#dbc98b', side: '#c9b778' },
];

/** The blocks the player can put down, in hotbar order. */
export const HOTBAR = [LOAM, SLATE, BLOOM, RIME];

/** What the player starts the run carrying. */
export const STARTING_BLOCKS = { [LOAM]: 32, [SLATE]: 12, [BLOOM]: 0, [RIME]: 0 };

/**
 * The four seasons: their names, the sky and water colours the world takes, a one-line note on the
 * rule that changes, and the accent colour the HUD uses.
 */
export const SEASONS = [
  {
    id: 'spring',
    name: 'Spring',
    note: 'Seed blocks bloom',
    sky: '#bfe9cf',
    fog: '#d6f2e0',
    water: '#4cb6da',
    accent: '#63c98b',
    ink: '#173a28',
  },
  {
    id: 'summer',
    name: 'Summer',
    note: 'Ice melts, low ground floods',
    sky: '#a9dcf2',
    fog: '#cdeefa',
    water: '#2f9fd8',
    accent: '#f2b23e',
    ink: '#3a2a0d',
  },
  {
    id: 'autumn',
    name: 'Autumn',
    note: 'Leaves fall as drift blocks',
    sky: '#f0d5b8',
    fog: '#f7e5cd',
    water: '#4a94b8',
    accent: '#e08a3c',
    ink: '#3a2410',
  },
  {
    id: 'winter',
    name: 'Winter',
    note: 'Water freezes into frost',
    sky: '#d8e5f0',
    fog: '#e9f2fa',
    water: '#9cc9de',
    accent: '#8fb6cf',
    ink: '#1d2c3a',
  },
];

/** The colour of one face of a block this season. */
export function blockColor(id, face, season) {
  const block = BLOCKS[id];
  const value = face === 'top' ? block.top : block.side;
  return typeof value === 'string' ? value : value[season];
}

const rgbCache = new Map();

/** A palette colour as 0–1 components, cached: the mesher asks for the same handful of hex strings. */
export function hexRgb(hex) {
  let value = rgbCache.get(hex);
  if (!value) {
    const n = Number.parseInt(hex.slice(1), 16);
    value = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    rgbCache.set(hex, value);
  }
  return value;
}
