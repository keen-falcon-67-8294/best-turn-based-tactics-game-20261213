// Cinder Banner — battle state and rules: movement flood-fill, combat maths,
// initiative order, status effects, win/lose. No drawing and no DOM here,
// so the same rules drive the player, the enemy AI and the screenshot poses.

import { COLS, ROWS, TERRAIN, CLASSES, HEROES, MAPS } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Small deterministic RNG (mulberry32) so screenshot poses and replays agree.
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeUnit(spec, side, at) {
  const c = CLASSES[spec.cls];
  return {
    id: spec.id, name: spec.name, cls: spec.cls, side,
    x: at[0], y: at[1], hp: c.hp, maxHp: c.hp,
    atk: c.atk, def: c.def, move: c.move, range: c.range, speed: c.speed, hit: c.hit,
    cd: 0, poison: 0, stunned: false, alive: true, acted: false,
  };
}

export function newBattle(mapIndex, seed, heroHp = null) {
  const map = MAPS[mapIndex];
  const units = [];
  HEROES.forEach((h, i) => {
    const u = makeUnit(h, 'hero', map.heroes[i]);
    if (heroHp && heroHp[h.id] != null) u.hp = Math.max(1, Math.min(u.maxHp, heroHp[h.id]));
    units.push(u);
  });
  for (const f of map.foes) units.push(makeUnit(f, 'foe', f.at));
  const state = {
    mapIndex, map, units, round: 1, queue: [], activeId: null,
    phase: 'move', // move -> action -> (ability targeting) -> next unit
    log: [], over: null, rng: makeRng(seed), seed,
    stats: { dealt: 0, taken: 0, kills: 0, heals: 0 },
  };
  log(state, map.name + '. ' + map.objective);
  startRound(state);
  return state;
}

export function log(state, text, kind = 'info') {
  state.log.push({ text, kind });
  if (state.log.length > 60) state.log.shift();
}

export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const active = (state) => state.units.find((u) => u.id === state.activeId) || null;
export const terrainAt = (state, x, y) => TERRAIN[state.map.rows[y][x]];
export const heroesAlive = (state) => state.units.filter((u) => u.alive && u.side === 'hero');
export const foesAlive = (state) => state.units.filter((u) => u.alive && u.side === 'foe');

// Initiative: fastest first; ties go to heroes, then roster order. The queue
// holds unit ids for the whole round and is what the turn-order bar renders.
export function startRound(state) {
  for (const u of state.units) u.acted = false;
  state.queue = state.units
    .filter((u) => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === b.side ? 0 : a.side === 'hero' ? -1 : 1))
    .map((u) => u.id);
  advance(state);
}

// Move to the next unit in the queue, applying start-of-turn effects.
// Returns events (for animation) via state.pendingFx.
export function advance(state) {
  state.pendingFx = [];
  while (state.queue.length > 0) {
    const id = state.queue.shift();
    const u = state.units.find((v) => v.id === id);
    if (!u || !u.alive) continue;
    u.acted = true;
    if (u.cd > 0) u.cd--;
    if (terrainAt(state, u.x, u.y).name === 'Wayshrine' && u.hp < u.maxHp) {
      const healed = Math.min(4, u.maxHp - u.hp);
      u.hp += healed;
      state.pendingFx.push({ type: 'float', x: u.x, y: u.y, text: '+' + healed, color: '#7fe08a' });
      log(state, u.name + ' rests at the wayshrine (+' + healed + ' HP).', 'heal');
    }
    if (u.poison > 0) {
      u.poison--;
      damage(state, u, 3, null, 'poison');
      log(state, 'Poison bites ' + u.name + ' for 3.', 'hurt');
      if (!u.alive) { if (checkEnd(state)) return; continue; }
    }
    if (u.stunned) {
      u.stunned = false;
      log(state, u.name + ' is stunned and loses the turn.', 'hurt');
      state.pendingFx.push({ type: 'float', x: u.x, y: u.y, text: 'STUNNED', color: '#ffd75e' });
      continue;
    }
    state.activeId = u.id;
    state.phase = 'move';
    state.moveFrom = { x: u.x, y: u.y };
    return;
  }
  state.round++;
  log(state, '— Round ' + state.round + ' —', 'round');
  startRound(state);
}

export function checkEnd(state) {
  if (foesAlive(state).length === 0) { state.over = 'victory'; state.activeId = null; return true; }
  if (heroesAlive(state).length === 0) { state.over = 'defeat'; state.activeId = null; return true; }
  return false;
}

// Dijkstra flood-fill: every tile the unit can reach this turn, with the
// cheapest path. Allies can be passed through; foes block; nobody may stop
// on an occupied tile.
export function reachable(state, unit) {
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] }]]);
  const frontier = [...best.values()];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBounds(x, y)) continue;
      const t = terrainAt(state, x, y);
      if (!isFinite(t.cost)) continue;
      const occ = unitAt(state, x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > unit.move) continue;
      const k = key(x, y);
      if (!best.has(k) || best.get(k).cost > cost) {
        const node = { x, y, cost, path: [...cur.path, { x, y }] };
        best.set(k, node);
        frontier.push(node);
      }
    }
  }
  for (const [k, node] of best) {
    const occ = unitAt(state, node.x, node.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}

// Effective attack range from a tile: high ground stretches ranged weapons.
export function rangeFrom(state, unit, x, y) {
  const [lo, hi] = unit.range;
  const bonus = hi > 1 && terrainAt(state, x, y).name === 'High ground' ? 1 : 0;
  return [lo, hi + bonus];
}

export function targetsFrom(state, unit, x, y) {
  const [lo, hi] = rangeFrom(state, unit, x, y);
  return state.units.filter((u) => {
    if (!u.alive || u.side === unit.side) return false;
    const d = Math.abs(u.x - x) + Math.abs(u.y - y);
    return d >= lo && d <= hi;
  });
}

// Every tile the unit could threaten after moving — the red overlay.
export function threatTiles(state, unit) {
  const tiles = new Set();
  for (const node of reachable(state, unit).values()) {
    const [lo, hi] = rangeFrom(state, unit, node.x, node.y);
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
      const d = Math.abs(x - node.x) + Math.abs(y - node.y);
      if (d >= lo && d <= hi) tiles.add(key(x, y));
    }
  }
  return tiles;
}

// The exact numbers the damage-preview panel shows, and combat then uses.
export function forecast(state, attacker, defender, opts = {}) {
  const ground = terrainAt(state, defender.x, defender.y);
  const pierce = !!opts.pierce;
  const dmg = Math.max(1, attacker.atk + (opts.bonus || 0) - (pierce ? 0 : defender.def + ground.def));
  const hit = Math.max(35, Math.min(100, attacker.hit - ground.evade + (opts.hitBonus || 0)));
  let counter = null;
  if (!opts.noCounter && defender.alive) {
    const [lo, hi] = rangeFrom(state, defender, defender.x, defender.y);
    const d = dist(attacker, defender);
    if (d >= lo && d <= hi) {
      const aGround = terrainAt(state, attacker.x, attacker.y);
      counter = {
        dmg: Math.max(1, Math.ceil((defender.atk - attacker.def - aGround.def) / 2)),
        hit: Math.max(35, Math.min(100, defender.hit - aGround.evade)),
      };
    }
  }
  return { dmg, hit, counter, lethal: dmg >= defender.hp, ground: ground.name };
}

export function damage(state, unit, amount, source, kind = 'hit') {
  unit.hp -= amount;
  if (source && source.side === 'hero' && unit.side === 'foe') state.stats.dealt += amount;
  if (unit.side === 'hero' && source && source.side === 'foe') state.stats.taken += amount;
  if (unit.hp <= 0 && unit.alive) {
    unit.hp = 0;
    unit.alive = false;
    if (unit.side === 'foe') state.stats.kills++;
    log(state, unit.name + ' falls!', unit.side === 'foe' ? 'kill' : 'hurt');
    state.queue = state.queue.filter((id) => id !== unit.id);
  }
  return unit.alive;
}

// Resolve one attack. Returns a list of fx events for the renderer:
// {type:'strike'|'float'|'die', ...}. Misses say why (terrain evade).
export function resolveAttack(state, attacker, defender, opts = {}) {
  const fx = [];
  const f = forecast(state, attacker, defender, opts);
  const roll = Math.floor(state.rng() * 100) + 1;
  fx.push({ type: 'strike', from: { x: attacker.x, y: attacker.y }, to: { x: defender.x, y: defender.y }, cls: attacker.cls });
  if (roll <= f.hit) {
    damage(state, defender, f.dmg, attacker);
    fx.push({ type: 'float', x: defender.x, y: defender.y, text: '-' + f.dmg, color: defender.side === 'hero' ? '#ff8a7a' : '#ffe08a' });
    log(state, attacker.name + ' hits ' + defender.name + ' for ' + f.dmg + (defender.alive ? ' (' + defender.hp + ' HP left).' : '.'),
      attacker.side === 'hero' ? 'hit' : 'hurt');
    if (attacker.cls === 'hexer' && defender.alive) {
      defender.poison = Math.max(defender.poison, 2);
      fx.push({ type: 'float', x: defender.x, y: defender.y, text: 'POISONED', color: '#b6e36b', dy: -18 });
      log(state, defender.name + ' is poisoned.', 'hurt');
    }
  } else {
    const why = f.ground === 'Pinewood' ? 'the pines swallow the shot' : f.ground === 'Wayshrine' ? 'the shrine wards it off' : 'it goes wide';
    fx.push({ type: 'float', x: defender.x, y: defender.y, text: 'MISS', color: '#cfd8e3' });
    log(state, attacker.name + ' misses ' + defender.name + ' — ' + why + ' (' + f.hit + '% to hit).', 'miss');
  }
  if (f.counter && defender.alive && !opts.noCounter) {
    const cRoll = Math.floor(state.rng() * 100) + 1;
    fx.push({ type: 'strike', from: { x: defender.x, y: defender.y }, to: { x: attacker.x, y: attacker.y }, cls: defender.cls, counter: true });
    if (cRoll <= f.counter.hit) {
      damage(state, attacker, f.counter.dmg, defender);
      fx.push({ type: 'float', x: attacker.x, y: attacker.y, text: '-' + f.counter.dmg, color: attacker.side === 'hero' ? '#ff8a7a' : '#ffe08a' });
      log(state, defender.name + ' counters for ' + f.counter.dmg + '.', 'info');
    } else {
      fx.push({ type: 'float', x: attacker.x, y: attacker.y, text: 'MISS', color: '#cfd8e3' });
      log(state, defender.name + "'s counter misses.", 'miss');
    }
  }
  checkEnd(state);
  return fx;
}

export function abilityOf(unit) {
  return CLASSES[unit.cls].ability;
}
