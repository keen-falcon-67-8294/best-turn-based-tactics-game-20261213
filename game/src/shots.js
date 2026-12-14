// Cinder Banner — screenshot poses. Each pose builds a real mid-battle state
// through the same rules the player uses (reachable(), forecast(), the
// initiative queue), then freezes it for the camera: ?shot=cover|forecast|nova|victory

import { newBattle, reachable, targetsFrom, forecast, log, key } from './state.js';

function place(state, id, x, y, hp) {
  const u = state.units.find((v) => v.id === id);
  u.x = x; u.y = y;
  if (hp != null) u.hp = hp;
  return u;
}

function setActive(state, id, phase) {
  state.activeId = id;
  state.phase = phase;
  const u = state.units.find((v) => v.id === id);
  state.moveFrom = { x: u.x, y: u.y };
  for (const v of state.units) v.acted = v.speed > u.speed && v.id !== id;
  state.queue = state.units
    .filter((v) => v.alive && v.id !== id && !v.acted)
    .sort((a, b) => b.speed - a.speed)
    .map((v) => v.id);
  u.acted = true;
  return u;
}

export function applyShot(name, seed) {
  if (name === 'cover') {
    // Sella the archer, mid-map-1: blue move range, red targets, path preview.
    const state = newBattle(0, seed);
    state.round = 3;
    place(state, 'bram', 6, 4, 24);
    place(state, 'sella', 5, 3, 20);
    place(state, 'ivo', 4, 5, 15);
    place(state, 'mira', 5, 6, 22);
    place(state, 'e1', 8, 4, 21); // brute at the ford exit
    place(state, 'e2', 8, 2, 13);
    place(state, 'e3', 7, 6, 16);
    place(state, 'e4', 10, 4, 15);
    place(state, 'e5', 9, 1, 26);
    const sella = setActive(state, 'sella', 'move');
    log(state, 'Bram hits Ghor for 6 (21 HP left).', 'hit');
    log(state, 'Nyx misses Bram — the pines swallow the shot (70% to hit).', 'miss');
    log(state, 'Mira mends Ivo (+9 HP, poison cleansed).', 'heal');
    const moveTiles = reachable(state, sella);
    const hover = { x: 6, y: 2 }; // high ground: +1 range
    const path = moveTiles.get(key(hover.x, hover.y))?.path;
    const targetIds = targetsFrom(state, sella, hover.x, hover.y).map((t) => t.id);
    return {
      state,
      view: {
        hover, cursor: hover, moveTiles, path, targetIds,
        promptTitle: 'SELLA — MOVE (move 4, range 2–3)',
        prompt: 'Blue = reachable. Red rings = foes in range from the hovered high ground (+1 range).',
      },
    };
  }
  if (name === 'forecast') {
    // Bram about to strike the brute, damage forecast open.
    const state = newBattle(0, seed);
    state.round = 4;
    place(state, 'bram', 7, 4, 19);
    place(state, 'sella', 5, 2, 14);
    place(state, 'ivo', 5, 5, 18);
    place(state, 'mira', 6, 6, 22);
    place(state, 'e1', 8, 4, 12);
    place(state, 'e2', 8, 2, 8);
    place(state, 'e3', 9, 6, 16);
    place(state, 'e4', 10, 4, 11);
    place(state, 'e5', 10, 1, 26);
    const bram = setActive(state, 'bram', 'action');
    const foe = state.units.find((v) => v.id === 'e1');
    log(state, 'Sella hits Nyx for 7 (8 HP left).', 'hit');
    log(state, 'Sable poisons Bram.', 'hurt');
    log(state, 'Poison bites Bram for 3.', 'hurt');
    bram.poison = 1;
    return {
      state,
      view: {
        hover: { x: 8, y: 4 }, cursor: { x: 8, y: 4 },
        targetIds: targetsFrom(state, bram, bram.x, bram.y).map((t) => t.id),
        forecast: { attacker: bram, defender: foe, f: forecast(state, bram, foe) },
        promptTitle: 'BRAM — ATTACK OR ACT',
        prompt: 'Click the red-ringed foe to strike. Q: Shield Bash · Space: wait · Esc: undo.',
      },
    };
  }
  if (name === 'nova') {
    // Ivo lining up Ember Nova on map 2, blast area highlighted.
    const state = newBattle(1, seed + 7);
    state.round = 5;
    place(state, 'bram', 6, 4, 16);
    place(state, 'sella', 4, 2, 20);
    place(state, 'ivo', 6, 6, 12);
    place(state, 'mira', 5, 5, 18);
    place(state, 'e1', 9, 4, 28); // Vex
    place(state, 'e2', 8, 5, 9);
    place(state, 'e3', 8, 7, 14);
    place(state, 'e4', 10, 2, 15);
    place(state, 'e5', 8, 4, 19);
    const ivo = setActive(state, 'ivo', 'ability');
    log(state, 'Vex hits Bram for 8 (16 HP left).', 'hurt');
    log(state, 'Sella pierces Pell for 5.', 'hit');
    const center = { x: 8, y: 5 };
    const abilityTiles = [];
    for (let x = center.x - 1; x <= center.x + 1; x++)
      for (let y = center.y - 1; y <= center.y + 1; y++) abilityTiles.push({ x, y });
    const targetIds = state.units
      .filter((v) => v.alive && v.side === 'foe' && Math.abs(v.x - center.x) <= 1 && Math.abs(v.y - center.y) <= 1)
      .map((v) => v.id);
    return {
      state,
      view: {
        hover: center, cursor: center, abilityTiles, targetIds,
        promptTitle: '✦ EMBER NOVA',
        prompt: 'Blast a 3×3 area within range 3 for 7 damage. Friendly fire is real. Click a highlighted target; Esc cancels.',
      },
    };
  }
  if (name === 'victory') {
    // Map 2 cleared: Vex fallen, stats card up.
    const state = newBattle(1, seed + 7);
    state.round = 9;
    place(state, 'bram', 8, 4, 11);
    place(state, 'sella', 7, 2, 14);
    place(state, 'ivo', 7, 6, 9);
    place(state, 'mira', 8, 5, 17);
    for (const u of state.units) if (u.side === 'foe') { u.alive = false; u.hp = 0; }
    state.over = 'victory';
    state.activeId = null;
    state.queue = [];
    state.stats = { dealt: 214, taken: 96, kills: 11, heals: 47 };
    log(state, 'Sella hits Vex for 8.', 'hit');
    log(state, 'Vex falls!', 'kill');
    log(state, 'The Cinder Banner flies over the ruins again.', 'round');
    return {
      state,
      view: {
        hover: null, cursor: { x: 8, y: 4 },
        promptTitle: 'VICTORY',
        prompt: 'The Cinder Banner flies again. Press Enter to play the campaign again.',
      },
    };
  }
  return null;
}
