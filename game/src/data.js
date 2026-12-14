// Cinder Banner — unit classes, terrain and the two battle maps.
// Everything is original: names, numbers and maps were written for this game.

export const COLS = 12;
export const ROWS = 9;

// Terrain legend used by the map strings below.
// cost: movement points to enter (Infinity = impassable)
// evade: hit-chance penalty for an attacker shooting into the tile
// def: flat damage reduction for a defender standing on it
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, evade: 0, def: 0, note: 'Open ground.' },
  'f': { name: 'Pinewood', cost: 2, evade: 20, def: 1, note: '+20 evade, +1 def, slow going.' },
  'h': { name: 'High ground', cost: 2, evade: 0, def: 1, note: '+1 def. Ranged units gain +1 range here.' },
  'w': { name: 'River', cost: Infinity, evade: 0, def: 0, note: 'Impassable. Ranged attacks fly over it.' },
  '#': { name: 'Ruined wall', cost: Infinity, evade: 0, def: 0, note: 'Impassable rubble.' },
  '+': { name: 'Wayshrine', cost: 1, evade: 10, def: 1, note: 'Heals 4 HP at the start of your turn.' },
};

// kind drives the silhouette drawn in render.js; range is [min, max] in tiles.
export const CLASSES = {
  knight: {
    title: 'Knight', hp: 30, atk: 9, def: 4, move: 4, range: [1, 1], speed: 6, hit: 90,
    ability: { name: 'Shield Bash', cd: 3, text: 'Adjacent foe: 5 damage + Stun.' },
    blurb: 'Armoured front line. Holds chokepoints and shrugs off arrows.',
  },
  archer: {
    title: 'Archer', hp: 20, atk: 8, def: 1, move: 4, range: [2, 3], speed: 9, hit: 88,
    ability: { name: 'Piercing Shot', cd: 3, text: 'Ignores defence; hits the foe behind too.' },
    blurb: 'Long reach, dead zone up close. Loves high ground.',
  },
  mage: {
    title: 'Ember Mage', hp: 18, atk: 10, def: 0, move: 3, range: [1, 2], speed: 7, hit: 85,
    ability: { name: 'Ember Nova', cd: 3, text: '3×3 blast, range 3, 7 damage. Friendly fire!' },
    blurb: 'Fragile, devastating. Keep her behind the knight.',
  },
  cleric: {
    title: 'Cleric', hp: 22, atk: 6, def: 2, move: 4, range: [1, 2], speed: 8, hit: 90,
    ability: { name: 'Mending Light', cd: 2, text: 'Heal an ally (range 3) for 12, cleanse poison.' },
    blurb: 'Keeps the banner standing. Her smite is no joke either.',
  },
  brute: {
    title: 'Cinder Brute', hp: 28, atk: 9, def: 3, move: 3, range: [1, 1], speed: 4, hit: 82,
    ability: null, blurb: 'Slow wall of muscle. Kite it or stun it.',
  },
  skirmisher: {
    title: 'Ash Skirmisher', hp: 18, atk: 6, def: 1, move: 5, range: [1, 1], speed: 10, hit: 90,
    ability: null, blurb: 'Fast knife. It will reach your back line if you let it.',
  },
  hexer: {
    title: 'Gloom Hexer', hp: 16, atk: 7, def: 0, move: 3, range: [1, 2], speed: 7, hit: 86,
    ability: null, blurb: 'Its bolts poison: 3 damage at the start of each turn.',
  },
  warlord: {
    title: 'Warlord Vex', hp: 34, atk: 11, def: 3, move: 4, range: [1, 1], speed: 6, hit: 88,
    ability: null, blurb: 'The banner-thief himself. Bring him down to end the war.',
  },
};

// The four heroes of the Cinder Banner, in roster order.
export const HEROES = [
  { id: 'bram', name: 'Bram', cls: 'knight' },
  { id: 'sella', name: 'Sella', cls: 'archer' },
  { id: 'ivo', name: 'Ivo', cls: 'mage' },
  { id: 'mira', name: 'Mira', cls: 'cleric' },
];

// Two maps. `rows` are terrain strings; spawns are [x, y] tiles.
export const MAPS = [
  {
    name: 'Map 1 — The Ford of Pines',
    objective: 'Defeat every raider. The river can only be crossed at the ford.',
    rows: [
      '..f....w..f.',
      '.f..h..w....',
      '....f..w..h.',
      '..#....w.f..',
      '.......f....',
      '..f....w..#.',
      '.h..f..w....',
      '.......+..f.',
      '..f....w....',
    ],
    heroes: [[1, 3], [0, 4], [1, 5], [0, 6]],
    foes: [
      { id: 'e1', name: 'Ghor', cls: 'brute', at: [9, 4] },
      { id: 'e2', name: 'Nyx', cls: 'skirmisher', at: [8, 2] },
      { id: 'e3', name: 'Pell', cls: 'skirmisher', at: [8, 6] },
      { id: 'e4', name: 'Sable', cls: 'hexer', at: [10, 4] },
      { id: 'e5', name: 'Rook', cls: 'brute', at: [10, 1] },
    ],
  },
  {
    name: 'Map 2 — Ruins of the Old Banner',
    objective: 'Warlord Vex holds the ruins. Defeat his whole war-band.',
    rows: [
      '.f..#....f..',
      '....#..h....',
      '..h....##.f.',
      '.f...+......',
      '....##..#...',
      '..f....#..h.',
      '.h..f.....f.',
      '....#..f....',
      '..f....+....',
    ],
    heroes: [[1, 2], [0, 4], [1, 6], [0, 3]],
    foes: [
      { id: 'e1', name: 'Vex', cls: 'warlord', at: [9, 4] },
      { id: 'e2', name: 'Nyx', cls: 'skirmisher', at: [7, 2] },
      { id: 'e3', name: 'Pell', cls: 'skirmisher', at: [7, 6] },
      { id: 'e4', name: 'Sable', cls: 'hexer', at: [10, 2] },
      { id: 'e5', name: 'Ghor', cls: 'brute', at: [8, 4] },
    ],
  },
];
