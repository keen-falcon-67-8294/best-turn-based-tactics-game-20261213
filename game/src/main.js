// Cinder Banner — game controller: input (mouse + keyboard), turn flow,
// animations, abilities, enemy turns and the two-map campaign. Rules live in
// state.js, drawing in render.js, enemy planning in ai.js.

import { COLS, ROWS, CLASSES, MAPS } from './data.js';
import {
  newBattle, active, reachable, targetsFrom, threatTiles, forecast,
  resolveAttack, damage, advance, checkEnd, log, unitAt, terrainAt, key, dist,
} from './state.js';
import { planFoeTurn } from './ai.js';
import { draw, tileAtPixel, panelButtons, W, H } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261213;

let state = newBattle(0, seed);
const view = {
  time: 0, cursor: { x: 1, y: 4 }, hover: null, moveTiles: null, targetIds: null,
  abilityTiles: null, threat: null, path: null, forecast: null,
  promptTitle: '', prompt: '', banner: null, floats: [], projectiles: [],
  unitPos: {}, flash: {}, shake: 0, busy: false, help: false, muted: false,
};
let animQueue = [];
let campaignStats = null;

function refreshOverlays() {
  view.moveTiles = null; view.targetIds = null; view.abilityTiles = null;
  view.path = null; view.forecast = null; view.threat = null;
  const u = active(state);
  if (state.over || view.busy || !u) { updatePrompt(); return; }
  if (u.side === 'foe') { updatePrompt(); return; }
  if (state.phase === 'move') {
    view.moveTiles = reachable(state, u);
    if (view.hover && view.moveTiles.has(key(view.hover.x, view.hover.y)))
      view.path = view.moveTiles.get(key(view.hover.x, view.hover.y)).path;
    // Show who would be in range from the hovered tile.
    const from = view.hover && view.moveTiles.has(key(view.hover.x, view.hover.y)) ? view.hover : u;
    view.targetIds = targetsFrom(state, u, from.x, from.y).map((t) => t.id);
  } else if (state.phase === 'action') {
    view.targetIds = targetsFrom(state, u, u.x, u.y).map((t) => t.id);
    if (view.hover) {
      const foe = unitAt(state, view.hover.x, view.hover.y);
      if (foe && view.targetIds.includes(foe.id))
        view.forecast = { attacker: u, defender: foe, f: forecast(state, u, foe) };
    }
  } else if (state.phase === 'ability') {
    view.abilityTiles = abilityTilesFor(u, view.hover);
    view.targetIds = abilityTargetsFor(u).map((t) => t.id);
  }
  // Hovering any foe (outside targeting) shows its threat range.
  if (view.hover && !view.forecast) {
    const foe = unitAt(state, view.hover.x, view.hover.y);
    if (foe && foe.side === 'foe' && state.phase === 'move') view.threat = threatTiles(state, foe);
  }
  updatePrompt();
}

function updatePrompt() {
  const u = active(state);
  if (state.over === 'victory') {
    view.promptTitle = state.mapIndex < MAPS.length - 1 ? 'MAP CLEARED' : 'VICTORY';
    view.prompt = state.mapIndex < MAPS.length - 1
      ? 'Press Enter to march on the ruins. Heroes heal +8 but keep their wounds.'
      : 'The Cinder Banner flies again. Press Enter to play the campaign again.';
    return;
  }
  if (state.over === 'defeat') {
    view.promptTitle = 'DEFEAT';
    view.prompt = 'All four heroes have fallen. Press Enter or R to try again — use the woods and the ford.';
    return;
  }
  if (!u) { view.promptTitle = ''; view.prompt = ''; return; }
  if (u.side === 'foe') {
    view.promptTitle = 'ENEMY TURN — ' + u.name.toUpperCase();
    view.prompt = CLASSES[u.cls].title + ' is moving. Watch the log; hover a foe on your turn to see its threat range.';
    return;
  }
  if (state.phase === 'move') {
    view.promptTitle = u.name.toUpperCase() + ' — MOVE (move ' + u.move + ', range ' +
      (u.range[0] === u.range[1] ? u.range[0] : u.range[0] + '–' + u.range[1]) + ')';
    view.prompt = 'Blue tiles are reachable; red rings mark foes in range from the hovered tile. Click to move, Space to stay.';
  } else if (state.phase === 'action') {
    view.promptTitle = u.name.toUpperCase() + ' — ATTACK OR ACT';
    view.prompt = view.targetIds && view.targetIds.length
      ? 'Hover a red-ringed foe for the damage forecast, click to strike. Q: ' +
        (CLASSES[u.cls].ability ? CLASSES[u.cls].ability.name : '—') + ' · Space: wait · Esc: undo move.'
      : 'No foe in range. Q for ability, Space to wait, Esc to undo the move.';
  } else if (state.phase === 'ability') {
    view.promptTitle = '✦ ' + CLASSES[u.cls].ability.name.toUpperCase();
    view.prompt = CLASSES[u.cls].ability.text + ' Click a highlighted target; Esc cancels.';
  }
}

// ---------- abilities ----------
function abilityTargetsFor(u) {
  if (u.cls === 'knight') return state.units.filter((v) => v.alive && v.side === 'foe' && dist(u, v) === 1);
  if (u.cls === 'archer') return targetsFrom(state, u, u.x, u.y);
  if (u.cls === 'cleric') return state.units.filter((v) => v.alive && v.side === 'hero' && dist(u, v) <= 3 && (v.hp < v.maxHp || v.poison > 0));
  return []; // mage targets a tile, not a unit
}

function abilityTilesFor(u, hover) {
  if (u.cls === 'mage') {
    const tiles = [];
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++)
      if (Math.abs(x - u.x) + Math.abs(y - u.y) <= 3) tiles.push({ x, y });
    if (hover && Math.abs(hover.x - u.x) + Math.abs(hover.y - u.y) <= 3) {
      // Emphasise the 3x3 blast by returning it twice-drawn via target rings:
      view.blastCenter = hover;
    }
    return tiles;
  }
  return abilityTargetsFor(u).map((t) => ({ x: t.x, y: t.y }));
}

function useAbility(u, tile) {
  const ability = CLASSES[u.cls].ability;
  const fx = [];
  if (u.cls === 'knight') {
    const foe = unitAt(state, tile.x, tile.y);
    if (!foe || foe.side !== 'foe' || dist(u, foe) !== 1) return false;
    fx.push({ type: 'strike', from: { x: u.x, y: u.y }, to: { x: foe.x, y: foe.y }, cls: 'knight' });
    damage(state, foe, 5, u);
    fx.push({ type: 'float', x: foe.x, y: foe.y, text: '-5 STUN', color: '#ffd75e' });
    if (foe.alive) foe.stunned = true;
    log(state, u.name + ' shield-bashes ' + foe.name + ' — 5 damage and stunned!', 'hit');
    sfx.hit();
  } else if (u.cls === 'archer') {
    const foe = unitAt(state, tile.x, tile.y);
    if (!foe || !targetsFrom(state, u, u.x, u.y).includes(foe)) return false;
    fx.push(...resolveAttack(state, u, foe, { pierce: true, hitBonus: 10 }));
    // The arrow carries on to the tile directly behind the target.
    const dx = Math.sign(foe.x - u.x), dy = Math.sign(foe.y - u.y);
    const behind = unitAt(state, foe.x + dx, foe.y + dy);
    if (behind && behind.side === 'foe' && behind.alive) {
      damage(state, behind, 5, u);
      fx.push({ type: 'float', x: behind.x, y: behind.y, text: '-5 pierced', color: '#ffe08a' });
      log(state, 'The arrow pierces through into ' + behind.name + ' for 5.', 'hit');
    }
    sfx.bow();
  } else if (u.cls === 'mage') {
    if (Math.abs(tile.x - u.x) + Math.abs(tile.y - u.y) > 3) return false;
    fx.push({ type: 'strike', from: { x: u.x, y: u.y }, to: tile, cls: 'mage' });
    let hitCount = 0;
    for (const v of [...state.units]) {
      if (!v.alive) continue;
      if (Math.abs(v.x - tile.x) <= 1 && Math.abs(v.y - tile.y) <= 1) {
        damage(state, v, 7, u);
        fx.push({ type: 'float', x: v.x, y: v.y, text: '-7', color: v.side === 'hero' ? '#ff8a7a' : '#ffb35e' });
        hitCount++;
      }
    }
    log(state, u.name + "'s Ember Nova scorches " + hitCount + ' unit' + (hitCount === 1 ? '' : 's') + ' for 7.', 'hit');
    sfx.magic();
    view.shake = 7;
  } else if (u.cls === 'cleric') {
    const ally = unitAt(state, tile.x, tile.y);
    if (!ally || ally.side !== 'hero' || dist(u, ally) > 3) return false;
    const healed = Math.min(12, ally.maxHp - ally.hp);
    ally.hp += healed;
    ally.poison = 0;
    state.stats.heals += healed;
    fx.push({ type: 'float', x: ally.x, y: ally.y, text: '+' + healed, color: '#7fe08a' });
    log(state, u.name + ' mends ' + ally.name + ' (+' + healed + ' HP, poison cleansed).', 'heal');
    sfx.heal();
  } else return false;
  u.cd = ability.cd;
  checkEnd(state);
  playFx(fx, () => endTurn());
  return true;
}

// ---------- turn flow ----------
function playFx(fx, done) {
  view.busy = true;
  refreshOverlays();
  let delay = 0;
  for (const e of fx) {
    if (e.type === 'strike') {
      animQueue.push({ at: view.time + delay, fn: () => {
        view.projectiles.push({ from: e.from, to: e.to, t: 0, color: projectileColor(e.cls), dur: 260 });
        if (e.cls === 'archer') sfx.bow();
        else if (e.cls === 'mage' || e.cls === 'hexer') sfx.magic();
        else sfx.swing();
      }});
      delay += 300;
    } else if (e.type === 'float') {
      animQueue.push({ at: view.time + delay, fn: () => {
        view.floats.push({ x: e.x, y: e.y, text: e.text, color: e.color, dy: e.dy || 0, t: 0 });
        const victim = unitAt(state, e.x, e.y);
        if (victim && e.text.startsWith('-')) { view.flash[victim.id] = 220; view.shake = Math.max(view.shake, 4); sfx.hit(); }
        if (e.text === 'MISS') sfx.miss();
      }});
      delay += 120;
    }
  }
  animQueue.push({ at: view.time + delay + 420, fn: () => { view.busy = false; done && done(); } });
}

function projectileColor(cls) {
  return { archer: '#ffe08a', mage: '#ff9a3c', hexer: '#b6e36b', cleric: '#fff3cf' }[cls] || '#ffffff';
}

function animateMove(u, path, done) {
  if (!path || path.length <= 1) { done && done(); return; }
  view.busy = true;
  sfx.move();
  let i = 0;
  const step = () => {
    i++;
    if (i >= path.length) {
      view.unitPos[u.id] = { x: u.x, y: u.y };
      view.busy = false;
      done && done();
      return;
    }
    const from = path[i - 1], to = path[i];
    const start = performance.now();
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / 130);
      view.unitPos[u.id] = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      if (t < 1) requestAnimationFrame(tick);
      else step();
    };
    tick();
  };
  step();
}

function endTurn() {
  if (state.over) { onBattleEnd(); refreshOverlays(); return; }
  advance(state);
  const fx = state.pendingFx || [];
  if (fx.length) playFx(fx, () => afterAdvance());
  else afterAdvance();
}

function afterAdvance() {
  if (state.over) { onBattleEnd(); refreshOverlays(); return; }
  const u = active(state);
  if (!u) return;
  view.cursor = { x: u.x, y: u.y };
  if (u.side === 'foe') {
    view.banner = { text: 'ENEMY TURN', sub: u.name + ' · ' + CLASSES[u.cls].title, color: '#ff8a6a', t: 0 };
    sfx.turn();
    refreshOverlays();
    setTimeout(() => runFoeTurn(u), 620);
  } else {
    sfx.select();
    refreshOverlays();
  }
}

function runFoeTurn(foe) {
  if (state.over || active(state) !== foe) return;
  const plan = planFoeTurn(state, foe);
  const path = plan.moveTo.path;
  foe.x = plan.moveTo.x; foe.y = plan.moveTo.y;
  animateMove(foe, path, () => {
    const target = plan.targetId ? state.units.find((v) => v.id === plan.targetId) : null;
    if (target && target.alive && targetsFrom(state, foe, foe.x, foe.y).includes(target)) {
      const fx = resolveAttack(state, foe, target);
      playFx(fx, () => endTurn());
    } else {
      log(state, foe.name + ' advances through the ' + terrainAt(state, foe.x, foe.y).name.toLowerCase() + '.', 'info');
      setTimeout(() => endTurn(), 260);
    }
  });
}

function onBattleEnd() {
  if (state.over === 'victory') {
    sfx.victory();
    view.banner = { text: state.mapIndex < MAPS.length - 1 ? 'MAP CLEARED!' : 'VICTORY!', sub: 'The banner stands.', color: '#e8b64c', t: 0 };
  } else {
    sfx.defeat();
    view.banner = { text: 'DEFEAT', sub: 'The banner falls…', color: '#ff8a6a', t: 0 };
  }
}

function nextMapOrRestart() {
  if (state.over === 'victory' && state.mapIndex < MAPS.length - 1) {
    const heroHp = {};
    for (const u of state.units) if (u.side === 'hero') heroHp[u.id] = u.alive ? u.hp + 8 : 10;
    const carried = { ...state.stats };
    state = newBattle(state.mapIndex + 1, seed + 7, heroHp);
    state.stats.dealt += carried.dealt;
    state.stats.taken += carried.taken;
    state.stats.kills += carried.kills;
    state.stats.heals += carried.heals;
    view.banner = { text: 'MAP 2', sub: state.map.name + ' — ' + state.map.objective, color: '#e8b64c', t: 0 };
  } else {
    state = newBattle(0, seed);
    view.banner = { text: 'MAP 1', sub: state.map.name + ' — ' + state.map.objective, color: '#e8b64c', t: 0 };
  }
  view.floats = []; view.projectiles = []; view.unitPos = {};
  afterAdvance();
}

// ---------- player actions ----------
function playerClick(tile) {
  if (view.help) { view.help = false; return; }
  if (state.over) { nextMapOrRestart(); return; }
  const u = active(state);
  if (!u || u.side !== 'hero' || view.busy) return;
  view.cursor = tile;
  if (state.phase === 'move') {
    const node = reachable(state, u).get(key(tile.x, tile.y));
    if (!node) {
      const foe = unitAt(state, tile.x, tile.y);
      if (foe && foe.side === 'foe') { view.hover = tile; refreshOverlays(); }
      return;
    }
    const path = node.path;
    u.x = tile.x; u.y = tile.y;
    animateMove(u, path, () => {
      state.phase = 'action';
      sfx.select();
      refreshOverlays();
    });
  } else if (state.phase === 'action') {
    const foe = unitAt(state, tile.x, tile.y);
    if (foe && foe.side === 'foe' && targetsFrom(state, u, u.x, u.y).includes(foe)) {
      const fx = resolveAttack(state, u, foe);
      playFx(fx, () => endTurn());
    }
  } else if (state.phase === 'ability') {
    if (!useAbility(u, tile)) sfx.miss();
  }
}

function pressButton(id) {
  const u = active(state);
  if (id === 'help') { view.help = !view.help; return; }
  if (!u || u.side !== 'hero' || view.busy || state.over) return;
  if (id === 'wait') {
    if (state.phase === 'move') { state.phase = 'action'; refreshOverlays(); }
    else { log(state, u.name + ' waits, watching the field.', 'info'); endTurn(); }
  } else if (id === 'undo') {
    if (state.phase !== 'move' && state.moveFrom) {
      u.x = state.moveFrom.x; u.y = state.moveFrom.y;
      view.unitPos[u.id] = { x: u.x, y: u.y };
      state.phase = 'move';
      refreshOverlays();
    }
  } else if (id === 'ability') {
    if (state.phase === 'action' && CLASSES[u.cls].ability && u.cd === 0) {
      state.phase = 'ability';
      sfx.select();
      refreshOverlays();
    }
  }
}

// ---------- input ----------
function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left) * (W / rect.width),
    y: (evt.clientY - rect.top) * (H / rect.height),
  };
}

canvas.addEventListener('mousemove', (evt) => {
  const p = canvasPos(evt);
  const tile = tileAtPixel(p.x, p.y);
  if (tile && (!view.hover || tile.x !== view.hover.x || tile.y !== view.hover.y)) {
    view.hover = tile;
    view.cursor = tile;
    if (!view.busy) refreshOverlays();
  }
});

canvas.addEventListener('click', (evt) => {
  const p = canvasPos(evt);
  for (const b of panelButtons(state, view)) {
    if (b.enabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      pressButton(b.id);
      return;
    }
  }
  const tile = tileAtPixel(p.x, p.y);
  if (tile) playerClick(tile);
});

window.addEventListener('keydown', (evt) => {
  const k = evt.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) evt.preventDefault();
  if (k === 'h') { view.help = !view.help; return; }
  if (k === 'm') { setMuted(!isMuted()); view.muted = isMuted(); return; }
  if (k === 'r') { state = newBattle(0, seed); view.floats = []; view.projectiles = []; view.unitPos = {}; afterAdvance(); return; }
  if (state.over && (k === 'enter' || k === ' ')) { nextMapOrRestart(); return; }
  const dirs = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
  if (dirs[k]) {
    view.cursor = {
      x: Math.max(0, Math.min(COLS - 1, view.cursor.x + dirs[k][0])),
      y: Math.max(0, Math.min(ROWS - 1, view.cursor.y + dirs[k][1])),
    };
    view.hover = view.cursor;
    if (!view.busy) refreshOverlays();
  } else if (k === 'enter') playerClick({ ...view.cursor });
  else if (k === ' ') pressButton('wait');
  else if (k === 'q') pressButton('ability');
  else if (k === 'escape') {
    if (view.help) view.help = false;
    else if (state.phase === 'ability') { state.phase = 'action'; refreshOverlays(); }
    else pressButton('undo');
  }
});

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  view.time = now;
  const dt = Math.min(50, now - last);
  last = now;
  animQueue = animQueue.filter((a) => {
    if (now >= a.at) { a.fn(); return false; }
    return true;
  });
  for (const f of view.floats) f.t += dt / 1100;
  view.floats = view.floats.filter((f) => f.t < 1);
  for (const p of view.projectiles) p.t += dt / p.dur;
  view.projectiles = view.projectiles.filter((p) => p.t < 1);
  for (const id in view.flash) { view.flash[id] -= dt; if (view.flash[id] <= 0) delete view.flash[id]; }
  if (view.shake > 0) view.shake = Math.max(0, view.shake - dt / 28);
  if (view.banner) {
    view.banner.t += dt / 1700;
    if (view.banner.t >= 1) view.banner = null;
  }
  draw(ctx, state, view);
  requestAnimationFrame(frame);
}

// Screenshot poses (?shot=cover|forecast|nova|victory) set up a real,
// mid-battle state through the same rules, then freeze for the camera.
const shot = params.get('shot');
if (shot) {
  const posed = applyShot(shot, seed);
  if (posed) {
    state = posed.state;
    Object.assign(view, posed.view);
    view.busy = true; // freeze: no AI, no timers
  }
  refreshOverlays();
  if (posed && posed.view.forecast) view.forecast = posed.view.forecast;
  if (posed && posed.view.abilityTiles) view.abilityTiles = posed.view.abilityTiles;
  if (posed && posed.view.targetIds) view.targetIds = posed.view.targetIds;
  if (posed && posed.view.moveTiles) view.moveTiles = posed.view.moveTiles;
  if (posed && posed.view.path) view.path = posed.view.path;
  if (posed && posed.view.banner) view.banner = posed.view.banner;
  if (posed && posed.view.floats) view.floats = posed.view.floats;
  view.busy = true;
  updatePrompt();
  if (posed && posed.view.promptTitle) { view.promptTitle = posed.view.promptTitle; view.prompt = posed.view.prompt; }
} else {
  view.banner = { text: 'MAP 1', sub: state.map.name + ' — ' + state.map.objective, color: '#e8b64c', t: 0 };
  afterAdvance();
}
requestAnimationFrame(frame);
