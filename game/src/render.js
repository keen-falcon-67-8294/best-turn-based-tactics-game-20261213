// Cinder Banner — all drawing. One 1280x720 canvas: the 12x9 board on the
// left, and a panel on the right carrying the turn order, the active unit's
// card, the damage forecast, action buttons and the combat log. Units are
// drawn as distinct silhouettes per class; terrain is procedural, no assets.

import { COLS, ROWS, CLASSES } from './data.js';
import { active, terrainAt, unitAt, key } from './state.js';

export const W = 1280, H = 720;
export const BOARD = { x: 24, y: 84, tile: 64 };
export const PANEL = { x: 812, w: 444 };

const INK = '#f3ead8';
const DIM = '#b8ab90';
const GOLD = '#e8b64c';
const HERO = '#2e8f86';
const FOE = '#b84a32';

const tileXY = (x, y) => [BOARD.x + x * BOARD.tile, BOARD.y + y * BOARD.tile];
export function tileAtPixel(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tile);
  const y = Math.floor((py - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

// Deterministic per-tile hash for grass tufts and stone speckles.
const hash = (x, y, n) => {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function panelButtons(state, view) {
  const u = active(state);
  const isHeroTurn = u && u.side === 'hero' && !state.over && !view.busy;
  const ability = u ? CLASSES[u.cls].ability : null;
  const x = PANEL.x + 16, w = (PANEL.w - 44) / 2;
  return [
    { id: 'ability', x, y: 468, w, h: 44, enabled: isHeroTurn && state.phase === 'action' && ability && u.cd === 0,
      label: ability ? '✦ ' + ability.name + (u.cd > 0 ? ' (' + u.cd + ')' : '') : '✦ Ability', sub: 'Q' },
    { id: 'wait', x: x + w + 12, y: 468, w, h: 44, enabled: isHeroTurn,
      label: state.phase === 'move' ? 'Stay & act' : 'Wait / end turn', sub: 'Space' },
    { id: 'undo', x, y: 520, w, h: 36, enabled: isHeroTurn && state.phase !== 'move',
      label: '↩ Undo move', sub: 'Esc' },
    { id: 'help', x: x + w + 12, y: 520, w, h: 36, enabled: true,
      label: view.help ? 'Close help' : 'How to play', sub: 'H' },
  ];
}

export function draw(ctx, state, view) {
  ctx.fillStyle = '#171a21';
  ctx.fillRect(0, 0, W, H);
  drawTopBar(ctx, state, view);
  drawBoard(ctx, state, view);
  drawPanel(ctx, state, view);
  if (view.banner) drawBanner(ctx, view.banner);
  if (state.over) drawEndOverlay(ctx, state, view);
  if (view.help) drawHelp(ctx);
}

function drawTopBar(ctx, state, view) {
  ctx.fillStyle = '#10131a';
  ctx.fillRect(0, 0, W, 72);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 70, W, 2);
  // Little banner mark.
  ctx.fillStyle = '#8a6a2f';
  ctx.fillRect(24, 14, 4, 44);
  ctx.fillStyle = '#c2543a';
  ctx.beginPath();
  ctx.moveTo(28, 16); ctx.lineTo(58, 24); ctx.lineTo(28, 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = '700 30px Georgia, serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('CINDER BANNER', 70, 30);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('a turn-based tactics tale in two maps', 72, 54);

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText(state.map.name, 560, 28);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText(state.map.objective, 560, 52);

  ctx.textAlign = 'right';
  ctx.fillStyle = GOLD;
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('Round ' + state.round, W - 24, 28);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = DIM;
  const foes = state.units.filter((u) => u.alive && u.side === 'foe').length;
  const heroes = state.units.filter((u) => u.alive && u.side === 'hero').length;
  ctx.fillText('heroes ' + heroes + '  ·  foes left ' + foes + (view.muted ? '  ·  muted (M)' : ''), W - 24, 52);
}

function drawBoard(ctx, state, view) {
  const { x: bx, y: by, tile } = BOARD;
  ctx.save();
  if (view.shake > 0) ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
  // Frame
  ctx.fillStyle = '#0d0f14';
  rr(ctx, bx - 8, by - 8, COLS * tile + 16, ROWS * tile + 16, 10); ctx.fill();
  ctx.strokeStyle = '#4a3f2a'; ctx.lineWidth = 2; ctx.stroke();

  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrain(ctx, state, x, y, view.time);

  // Overlays: move range (blue), attack targets (red), ability area (orange),
  // a hovered foe's threat (hatched red wash), path preview, cursor.
  if (view.threat) {
    ctx.fillStyle = 'rgba(200,60,40,0.16)';
    for (const k of view.threat) {
      const [x, y] = k.split(',').map(Number);
      const [px, py] = tileXY(x, y);
      ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
    }
  }
  if (view.moveTiles) {
    for (const node of view.moveTiles.values()) {
      const [px, py] = tileXY(node.x, node.y);
      ctx.fillStyle = 'rgba(70,150,255,0.34)';
      ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
      ctx.strokeStyle = 'rgba(150,200,255,0.85)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 5);
    }
  }
  if (view.abilityTiles) {
    for (const t of view.abilityTiles) {
      const [px, py] = tileXY(t.x, t.y);
      ctx.fillStyle = 'rgba(255,140,40,0.38)';
      ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
      ctx.strokeStyle = 'rgba(255,190,90,0.95)';
      ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 5);
    }
  }
  if (view.targetIds) {
    for (const id of view.targetIds) {
      const u = state.units.find((v) => v.id === id);
      if (!u || !u.alive) continue;
      const [px, py] = tileXY(u.x, u.y);
      ctx.strokeStyle = '#ff5a3c';
      ctx.lineWidth = 3;
      ctx.strokeRect(px + 3, py + 3, tile - 6, tile - 6);
      // corner ticks
      ctx.fillStyle = '#ff5a3c';
      for (const [cx, cy] of [[px + 3, py + 3], [px + tile - 11, py + 3], [px + 3, py + tile - 11], [px + tile - 11, py + tile - 11]])
        ctx.fillRect(cx, cy, 8, 8);
    }
  }
  if (view.path && view.path.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 7]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    view.path.forEach((p, i) => {
      const [px, py] = tileXY(p.x, p.y);
      if (i === 0) ctx.moveTo(px + tile / 2, py + tile / 2);
      else ctx.lineTo(px + tile / 2, py + tile / 2);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Grid lines
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(bx + x * tile + 0.5, by); ctx.lineTo(bx + x * tile + 0.5, by + ROWS * tile); ctx.stroke(); }
  for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(bx, by + y * tile + 0.5); ctx.lineTo(bx + COLS * tile, by + y * tile + 0.5); ctx.stroke(); }

  // Units (sorted by row so lower ones overlap naturally)
  const sorted = [...state.units].filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) {
    const pos = view.unitPos && view.unitPos[u.id] ? view.unitPos[u.id] : { x: u.x, y: u.y };
    drawUnit(ctx, state, u, pos.x, pos.y, view);
  }

  // Projectiles / strike arcs
  for (const p of view.projectiles || []) {
    const t = p.t;
    const [x1, y1] = tileXY(p.from.x, p.from.y);
    const [x2, y2] = tileXY(p.to.x, p.to.y);
    const cx = x1 + tile / 2 + (x2 - x1) * t;
    const cy = y1 + tile / 2 + (y2 - y1) * t - Math.sin(t * Math.PI) * 26;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = p.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - (x2 - x1) * 0.06, cy - (y2 - y1) * 0.06 + 6); ctx.lineTo(cx, cy); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Floating combat text
  ctx.textAlign = 'center';
  for (const f of view.floats || []) {
    const [px, py] = tileXY(f.x, f.y);
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.globalAlpha = Math.max(0, 1 - f.t);
    ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 4;
    const yy = py + 14 - f.t * 34 + (f.dy || 0);
    ctx.strokeText(f.text, px + tile / 2, yy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, px + tile / 2, yy);
    ctx.globalAlpha = 1;
  }

  // Keyboard cursor
  if (view.cursor) {
    const [px, py] = tileXY(view.cursor.x, view.cursor.y);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    const c = 13;
    for (const [sx, sy, dx, dy] of [[px + 2, py + 2, 1, 1], [px + tile - 2, py + 2, -1, 1], [px + 2, py + tile - 2, 1, -1], [px + tile - 2, py + tile - 2, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(sx + dx * c, sy); ctx.lineTo(sx, sy); ctx.lineTo(sx, sy + dy * c);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Footer hints under the board
  ctx.fillStyle = DIM;
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('Mouse: click a blue tile to move, a red foe to attack.   Keys: WASD/arrows cursor · Enter confirm · Q ability · Space wait · Esc undo · H help · M mute · R restart', bx, by + ROWS * tile + 26);
}

function drawTerrain(ctx, state, x, y, time) {
  const [px, py] = tileXY(x, y);
  const t = BOARD.tile;
  const ch = state.map.rows[y][x];
  const even = (x + y) % 2 === 0;
  if (ch === 'w') {
    ctx.fillStyle = even ? '#2b5f7a' : '#2f6784';
    ctx.fillRect(px, py, t, t);
    ctx.strokeStyle = 'rgba(190,230,255,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18 + Math.sin(time / 700 + x + i) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 8, wy);
      ctx.quadraticCurveTo(px + 22, wy - 5, px + 36, wy);
      ctx.quadraticCurveTo(px + 48, wy + 5, px + 56, wy);
      ctx.stroke();
    }
    return;
  }
  // Meadow base under everything else
  ctx.fillStyle = even ? '#5d7a3d' : '#557138';
  ctx.fillRect(px, py, t, t);
  ctx.strokeStyle = 'rgba(30,50,20,0.5)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    const gx = px + 8 + hash(x, y, i) * 48;
    const gy = py + 12 + hash(y, x, i + 9) * 44;
    ctx.beginPath();
    ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6);
    ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 4, gy - 7);
    ctx.stroke();
  }
  if (ch === 'f') {
    for (const [ox, oy, s] of [[18, 40, 1], [42, 34, 0.85], [30, 50, 0.7]]) {
      ctx.fillStyle = '#4a3520';
      ctx.fillRect(px + ox - 2, py + oy, 4, 10);
      ctx.fillStyle = '#2c5230';
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy - 30 * s);
      ctx.lineTo(px + ox - 13 * s, py + oy + 2);
      ctx.lineTo(px + ox + 13 * s, py + oy + 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#38663c';
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy - 30 * s);
      ctx.lineTo(px + ox - 8 * s, py + oy - 8 * s);
      ctx.lineTo(px + ox + 8 * s, py + oy - 8 * s);
      ctx.closePath(); ctx.fill();
    }
  } else if (ch === 'h') {
    ctx.fillStyle = '#8a7a52';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 52);
    ctx.quadraticCurveTo(px + 32, py + 6, px + 58, py + 52);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a08c5e';
    ctx.beginPath();
    ctx.moveTo(px + 18, py + 52);
    ctx.quadraticCurveTo(px + 32, py + 18, px + 46, py + 52);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,244,200,0.85)';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲ +1 RNG', px + 32, py + 60);
  } else if (ch === '#') {
    ctx.fillStyle = '#6d6a63';
    ctx.fillRect(px + 4, py + 18, 56, 38);
    ctx.fillStyle = '#7e7a71';
    ctx.fillRect(px + 4, py + 18, 56, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    for (const yy of [30, 43]) { ctx.beginPath(); ctx.moveTo(px + 4, py + yy); ctx.lineTo(px + 60, py + yy); ctx.stroke(); }
    for (const xx of [22, 42]) { ctx.beginPath(); ctx.moveTo(px + xx, py + 18); ctx.lineTo(px + xx, py + 56); ctx.stroke(); }
    ctx.fillStyle = '#5d7a3d';
    ctx.fillRect(px + 8, py + 12, 18, 8);
    ctx.fillRect(px + 40, py + 10, 14, 9);
  } else if (ch === '+') {
    const glow = 0.5 + Math.sin(time / 500) * 0.18;
    ctx.fillStyle = `rgba(255,220,120,${glow * 0.35})`;
    ctx.beginPath(); ctx.arc(px + 32, py + 34, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9a9484';
    ctx.fillRect(px + 24, py + 30, 16, 24);
    ctx.fillStyle = '#b3ac99';
    ctx.fillRect(px + 20, py + 24, 24, 8);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(px + 32, py + 18, 6, 0, Math.PI * 2); ctx.fill();
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,240,190,0.95)';
    ctx.fillText('✚ HEAL', px + 32, py + 62);
  }
}

const CLASS_COLORS = {
  knight: '#3f6fb5', archer: '#4d8a4a', mage: '#8a4fb5', cleric: '#d9c27a',
  brute: '#7a4a32', skirmisher: '#5c5c6e', hexer: '#4a5d3a', warlord: '#8c2f2f',
};

function drawUnit(ctx, state, u, fx, fy, view) {
  const t = BOARD.tile;
  const cx = BOARD.x + fx * t + t / 2;
  const cy = BOARD.y + fy * t + t / 2;
  const isActive = state.activeId === u.id && !state.over;
  const bob = isActive ? Math.sin(view.time / 280) * 2 : 0;
  const flash = view.flash && view.flash[u.id] > 0;

  // Ground shadow + side ring
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 22, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'hero' ? '#57d9c9' : '#ff7a5c';
  ctx.lineWidth = isActive ? 3.5 : 2;
  ctx.beginPath(); ctx.ellipse(cx, cy + 22, 20, 7, 0, 0, Math.PI * 2); ctx.stroke();
  if (isActive) {
    const pulse = 24 + Math.sin(view.time / 220) * 3;
    ctx.strokeStyle = 'rgba(255,215,94,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy - 2 + bob, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 42 + bob); ctx.lineTo(cx + 7, cy - 42 + bob); ctx.lineTo(cx, cy - 33 + bob);
    ctx.closePath(); ctx.fill();
  }

  ctx.save();
  ctx.translate(cx, cy + bob);
  if (u.acted && !isActive && u.side === 'hero') ctx.globalAlpha = 0.82;
  const body = flash ? '#ffffff' : CLASS_COLORS[u.cls];
  const dark = flash ? '#ddd' : shade(body, -38);
  const skin = flash ? '#fff' : '#e8c39a';

  // Cloak / cape behind bulky classes
  if (u.cls === 'warlord' || u.cls === 'mage' || u.cls === 'hexer') {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-13, -8); ctx.lineTo(13, -8); ctx.lineTo(18, 22); ctx.lineTo(-18, 22);
    ctx.closePath(); ctx.fill();
  }
  // Body
  const wide = u.cls === 'brute' || u.cls === 'warlord' ? 17 : 13;
  ctx.fillStyle = body;
  rr(ctx, -wide, -10, wide * 2, 32, 8); ctx.fill();
  ctx.fillStyle = dark;
  rr(ctx, -wide, 12, wide * 2, 10, 5); ctx.fill();
  // Belt / sash in side colour
  ctx.fillStyle = u.side === 'hero' ? GOLD : '#2b2b33';
  ctx.fillRect(-wide, 6, wide * 2, 4);
  // Head
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, -19, 9.5, 0, Math.PI * 2); ctx.fill();
  // Eyes
  ctx.fillStyle = '#26221c';
  ctx.fillRect(-4.5, -20, 2.4, 2.4);
  ctx.fillRect(2.2, -20, 2.4, 2.4);

  drawClassGear(ctx, u, body, dark, flash);
  ctx.restore();

  // HP bar + name
  const bw = 46;
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  rr(ctx, cx - bw / 2 - 1, cy + 27, bw + 2, 9, 3); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#69c24a' : frac > 0.25 ? '#e8b64c' : '#e05252';
  if (frac > 0) { rr(ctx, cx - bw / 2, cy + 28, bw * frac, 7, 3); ctx.fill(); }
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(u.hp + '/' + u.maxHp, cx, cy + 31.5);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 3;
  ctx.strokeText(u.name, cx, cy - 38 + bob);
  ctx.fillStyle = u.side === 'hero' ? '#d8fff6' : '#ffd9cf';
  ctx.fillText(u.name, cx, cy - 38 + bob);
  // Status pips
  let pipX = cx - 14;
  if (u.poison > 0) { ctx.fillStyle = '#b6e36b'; ctx.font = '11px system-ui'; ctx.fillText('☠', pipX, cy + 18); pipX += 13; }
  if (u.stunned) { ctx.fillStyle = '#ffd75e'; ctx.font = '11px system-ui'; ctx.fillText('✦', pipX, cy + 18); }
}

function drawClassGear(ctx, u, body, dark, flash) {
  const steel = flash ? '#fff' : '#c9d2dc';
  switch (u.cls) {
    case 'knight': {
      ctx.fillStyle = steel;
      ctx.beginPath(); ctx.arc(0, -21, 10.5, Math.PI, 0); ctx.fill();
      ctx.fillRect(-10.5, -22, 21, 4);
      ctx.fillStyle = '#c2543a'; // plume
      ctx.beginPath(); ctx.moveTo(0, -31); ctx.quadraticCurveTo(10, -34, 12, -24); ctx.quadraticCurveTo(5, -27, 0, -26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3f6fb5'; // shield
      rr(ctx, -24, -8, 15, 26, 4); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = GOLD; ctx.fillRect(-18, -3, 3, 14);
      ctx.strokeStyle = steel; ctx.lineWidth = 3.5; // sword
      ctx.beginPath(); ctx.moveTo(15, 8); ctx.lineTo(24, -14); ctx.stroke();
      break;
    }
    case 'archer': {
      ctx.fillStyle = dark; // hood
      ctx.beginPath(); ctx.arc(0, -20, 11.5, Math.PI * 0.95, Math.PI * 2.05); ctx.lineTo(9, -12); ctx.lineTo(-9, -12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3.5; // bow
      ctx.beginPath(); ctx.arc(17, -2, 17, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(17 + Math.cos(-1.25) * 17, -2 + Math.sin(-1.25) * 17);
      ctx.lineTo(17 + Math.cos(1.25) * 17, -2 + Math.sin(1.25) * 17);
      ctx.stroke();
      ctx.strokeStyle = steel; ctx.lineWidth = 2; // arrow
      ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(30, -2); ctx.stroke();
      break;
    }
    case 'mage': {
      ctx.fillStyle = dark; // pointed hat
      ctx.beginPath(); ctx.moveTo(-12, -24); ctx.lineTo(2, -46); ctx.lineTo(13, -24); ctx.closePath(); ctx.fill();
      ctx.fillRect(-14, -26, 28, 4);
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(2, -46, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3.5; // staff
      ctx.beginPath(); ctx.moveTo(16, 20); ctx.lineTo(19, -18); ctx.stroke();
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath(); ctx.arc(19, -22, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe08a';
      ctx.beginPath(); ctx.arc(19, -22, 3, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'cleric': {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3; // circlet
      ctx.beginPath(); ctx.arc(0, -22, 10, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.fillStyle = '#fff3cf'; // robe trim
      ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(6, -8); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3.5; // staff with cross
      ctx.beginPath(); ctx.moveTo(16, 20); ctx.lineTo(16, -20); ctx.stroke();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(16, -28); ctx.lineTo(16, -14); ctx.moveTo(9, -23); ctx.lineTo(23, -23); ctx.stroke();
      break;
    }
    case 'brute': {
      ctx.fillStyle = '#e8dcc0'; // horns
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 8, -26); ctx.quadraticCurveTo(s * 20, -30, s * 19, -18); ctx.quadraticCurveTo(s * 13, -21, s * 8, -19);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = dark; // jaw guard
      rr(ctx, -9, -15, 18, 7, 3); ctx.fill();
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 5; // club
      ctx.beginPath(); ctx.moveTo(18, 12); ctx.lineTo(26, -12); ctx.stroke();
      ctx.fillStyle = '#6d5136';
      ctx.beginPath(); ctx.arc(27, -15, 7, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'skirmisher': {
      ctx.fillStyle = dark; // deep hood + mask
      ctx.beginPath(); ctx.arc(0, -20, 11.5, Math.PI * 0.9, Math.PI * 2.1); ctx.lineTo(9, -10); ctx.lineTo(-9, -10); ctx.closePath(); ctx.fill();
      ctx.fillRect(-8, -17, 16, 6);
      ctx.strokeStyle = steel; ctx.lineWidth = 3; // twin daggers
      ctx.beginPath(); ctx.moveTo(-15, 6); ctx.lineTo(-23, -6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(15, 6); ctx.lineTo(23, -6); ctx.stroke();
      break;
    }
    case 'hexer': {
      ctx.fillStyle = dark; // crooked hat
      ctx.beginPath(); ctx.moveTo(-12, -24); ctx.lineTo(-2, -42); ctx.lineTo(8, -34); ctx.lineTo(13, -24); ctx.closePath(); ctx.fill();
      ctx.fillRect(-14, -26, 28, 4);
      ctx.strokeStyle = '#5d4a30'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(16, 20); ctx.lineTo(20, -14); ctx.stroke();
      ctx.fillStyle = '#b6e36b'; // poison orb
      ctx.beginPath(); ctx.arc(20, -19, 5.5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'warlord': {
      ctx.fillStyle = GOLD; // crown
      ctx.beginPath();
      ctx.moveTo(-10, -26); ctx.lineTo(-10, -36); ctx.lineTo(-4, -29); ctx.lineTo(0, -38);
      ctx.lineTo(4, -29); ctx.lineTo(10, -36); ctx.lineTo(10, -26);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a3f4a'; // pauldrons
      ctx.beginPath(); ctx.arc(-16, -8, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(16, -8, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = steel; ctx.lineWidth = 4.5; // greatsword
      ctx.beginPath(); ctx.moveTo(17, 10); ctx.lineTo(27, -20); ctx.stroke();
      break;
    }
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

function drawPanel(ctx, state, view) {
  const { x, w } = PANEL;
  ctx.fillStyle = '#1d212b';
  rr(ctx, x, 84, w, 576, 10); ctx.fill();
  ctx.strokeStyle = '#4a3f2a'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';

  // ---- Turn order ----
  ctx.fillStyle = GOLD;
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('TURN ORDER  ·  round ' + state.round, x + 16, 104);
  const order = [];
  const act = active(state);
  if (act) order.push(act);
  for (const id of state.queue) {
    const u = state.units.find((v) => v.id === id);
    if (u && u.alive) order.push(u);
  }
  const done = state.units.filter((u) => u.alive && u.acted && u !== act);
  let cx = x + 16;
  const chip = (u, mode) => {
    const cw = 62;
    ctx.globalAlpha = mode === 'done' ? 0.38 : 1;
    ctx.fillStyle = mode === 'active' ? '#3d3423' : '#262b37';
    rr(ctx, cx, 116, cw, 44, 7); ctx.fill();
    ctx.strokeStyle = mode === 'active' ? GOLD : u.side === 'hero' ? HERO : FOE;
    ctx.lineWidth = mode === 'active' ? 2.5 : 1.5;
    ctx.stroke();
    ctx.fillStyle = CLASS_COLORS[u.cls];
    ctx.beginPath(); ctx.arc(cx + 14, 132, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(u.name[0], cx + 14, 132.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = '700 11.5px system-ui, sans-serif';
    ctx.fillText(u.name, cx + 26, 128);
    ctx.fillStyle = DIM;
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText('♥' + u.hp + ' ⚡' + u.speed, cx + 25, 144);
    ctx.globalAlpha = 1;
    cx += cw + 6;
  };
  // Two rows max: active+queue first, then already-acted dimmed.
  const rowY = [116, 166];
  let row = 0;
  cx = x + 16;
  const chipAt = (u, mode) => {
    if (cx > x + w - 70) { row++; cx = x + 16; }
    if (row > 1) return;
    const saveY = 116;
    ctx.save();
    ctx.translate(0, rowY[row] - saveY);
    chip(u, mode);
    ctx.restore();
  };
  order.forEach((u, i) => chipAt(u, i === 0 && act ? 'active' : 'next'));
  done.forEach((u) => chipAt(u, 'done'));

  // ---- Active unit card / forecast ----
  const cardY = 222;
  ctx.fillStyle = '#262b37';
  rr(ctx, x + 16, cardY, w - 32, 150, 9); ctx.fill();
  ctx.strokeStyle = '#3a4152'; ctx.lineWidth = 1.5; ctx.stroke();
  if (view.forecast) drawForecast(ctx, state, view, cardY);
  else if (act) drawUnitCard(ctx, state, act, view, cardY);
  else {
    ctx.fillStyle = INK;
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(state.over === 'victory' ? 'The banner stands!' : 'The banner has fallen…', x + 32, cardY + 40);
  }

  // ---- Phase prompt ----
  ctx.fillStyle = '#171b24';
  rr(ctx, x + 16, 384, w - 32, 72, 9); ctx.fill();
  ctx.strokeStyle = '#3a4152'; ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(view.promptTitle || '', x + 30, 402);
  ctx.fillStyle = INK;
  ctx.font = '14.5px system-ui, sans-serif';
  wrapText(ctx, view.prompt || '', x + 30, 424, w - 60, 19, 2);

  // ---- Buttons ----
  for (const b of panelButtons(state, view)) {
    ctx.fillStyle = b.enabled ? '#31405c' : '#232833';
    rr(ctx, b.x, b.y, b.w, b.h, 8); ctx.fill();
    ctx.strokeStyle = b.enabled ? '#5b7bb0' : '#333a48';
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = b.enabled ? '#fff' : '#6d7686';
    ctx.font = '700 14.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 - 1);
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = b.enabled ? '#a9c2e8' : '#565f6e';
    ctx.fillText('[' + b.sub + ']', b.x + b.w / 2, b.y + b.h - 9);
    ctx.textAlign = 'left';
  }

  // ---- Combat log ----
  ctx.fillStyle = GOLD;
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('BATTLE LOG', x + 16, 576);
  const lines = state.log.slice(-5);
  ctx.font = '13px system-ui, sans-serif';
  lines.forEach((entry, i) => {
    ctx.fillStyle = { hit: '#a8e6a1', kill: '#ffd75e', hurt: '#ff9a86', heal: '#8fe3a8', miss: '#9fb2c8', round: GOLD }[entry.kind] || '#d8cfb8';
    const text = entry.text.length > 58 ? entry.text.slice(0, 57) + '…' : entry.text;
    ctx.fillText('· ' + text, x + 16, 596 + i * 19);
  });
}

function drawUnitCard(ctx, state, u, view, y) {
  const x = PANEL.x;
  const c = CLASSES[u.cls];
  ctx.fillStyle = CLASS_COLORS[u.cls];
  ctx.beginPath(); ctx.arc(x + 48, y + 42, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'hero' ? '#57d9c9' : '#ff7a5c';
  ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '800 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(u.name[0], x + 48, y + 43);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText(u.name + '  ·  ' + c.title, x + 86, y + 30);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText((u.side === 'hero' ? 'Hero of the Cinder Banner' : 'Raider') + '  ·  standing on ' + terrainAt(state, u.x, u.y).name, x + 86, y + 52);
  // HP bar
  const bw = PANEL.w - 118;
  ctx.fillStyle = '#14171f';
  rr(ctx, x + 86, y + 62, bw, 14, 4); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#69c24a' : frac > 0.25 ? '#e8b64c' : '#e05252';
  if (frac > 0) { rr(ctx, x + 86, y + 62, bw * frac, 14, 4); ctx.fill(); }
  ctx.fillStyle = '#fff';
  ctx.font = '700 11.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HP ' + u.hp + ' / ' + u.maxHp, x + 86 + bw / 2, y + 69.5);
  ctx.textAlign = 'left';
  // Stat chips
  const stats = [
    ['ATK', u.atk], ['DEF', u.def], ['MOVE', u.move],
    ['RANGE', u.range[0] === u.range[1] ? u.range[0] : u.range[0] + '–' + u.range[1]],
    ['SPEED', u.speed], ['HIT', u.hit + '%'],
  ];
  let sx = x + 32;
  for (const [label, val] of stats) {
    ctx.fillStyle = '#1b1f29';
    rr(ctx, sx, y + 88, 62, 34, 6); ctx.fill();
    ctx.fillStyle = DIM;
    ctx.font = '700 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, sx + 31, y + 98);
    ctx.fillStyle = INK;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(String(val), sx + 31, y + 113);
    ctx.textAlign = 'left';
    sx += 68;
  }
  ctx.fillStyle = DIM;
  ctx.font = '12.5px system-ui, sans-serif';
  const note = c.ability
    ? '✦ ' + c.ability.name + (u.cd > 0 ? ' (in ' + u.cd + ')' : ' ✓') + ' — ' + c.ability.text
    : c.blurb;
  wrapText(ctx, note, x + 32, y + 136, PANEL.w - 64, 16, 1);
}

function drawForecast(ctx, state, view, y) {
  const x = PANEL.x;
  const { attacker, defender, f } = view.forecast;
  ctx.fillStyle = GOLD;
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('⚔ DAMAGE FORECAST — click the foe to strike', x + 32, y + 24);
  const side = (u, sx, color) => {
    ctx.fillStyle = CLASS_COLORS[u.cls];
    ctx.beginPath(); ctx.arc(sx + 22, y + 66, 21, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '800 19px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(u.name[0], sx + 22, y + 67);
    ctx.fillStyle = INK;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(u.name, sx + 22, y + 102);
    ctx.fillStyle = DIM;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(CLASSES[u.cls].title + ' · ♥' + u.hp, sx + 22, y + 119);
    ctx.textAlign = 'left';
  };
  side(attacker, x + 44, '#57d9c9');
  side(defender, x + PANEL.w - 132, '#ff7a5c');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff8a6a';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(f.dmg + ' dmg', x + PANEL.w / 2, y + 56);
  ctx.fillStyle = INK;
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(f.hit + '% to hit', x + PANEL.w / 2, y + 82);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = DIM;
  const lines = [];
  if (f.ground === 'Pinewood') lines.push('Pinewood cover: −20% hit, +1 def');
  if (f.ground === 'High ground') lines.push('High ground: +1 def');
  if (f.lethal) lines.push('☠ This blow would finish ' + defender.name + '!');
  if (f.counter) lines.push('Counter ' + f.counter.dmg + ' dmg @ ' + f.counter.hit + '%');
  else lines.push('No counterattack in range.');
  lines.slice(0, 2).forEach((line, i) => {
    ctx.fillStyle = line.startsWith('☠') ? '#ffd75e' : DIM;
    ctx.fillText(line, x + PANEL.w / 2, y + 106 + i * 18);
  });
  ctx.textAlign = 'left';
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else line = test;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

function drawBanner(ctx, banner) {
  const t = banner.t;
  const alpha = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.fillStyle = 'rgba(10,12,18,0.82)';
  ctx.fillRect(0, 300, 800, 92);
  ctx.fillStyle = banner.color || GOLD;
  ctx.fillRect(0, 300, 800, 3);
  ctx.fillRect(0, 389, 800, 3);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 40px Georgia, serif';
  ctx.fillText(banner.text, 400, 338);
  if (banner.sub) {
    ctx.fillStyle = INK;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(banner.sub, 400, 370);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawEndOverlay(ctx, state, view) {
  ctx.fillStyle = 'rgba(8,10,15,0.78)';
  ctx.fillRect(0, 84, 800, 576);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const victory = state.over === 'victory';
  const finalMap = state.mapIndex >= 1;
  ctx.fillStyle = victory ? GOLD : '#ff8a6a';
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText(victory ? (finalMap ? 'THE BANNER IS OURS!' : 'MAP CLEARED!') : 'THE BANNER FALLS', 400, 240);
  ctx.fillStyle = INK;
  ctx.font = '17px system-ui, sans-serif';
  const sub = victory
    ? (finalMap ? 'Warlord Vex is beaten and the ford road is free again.' : 'The raiders break. Vex himself waits in the ruins…')
    : 'The raiders scatter the banner. Regroup and try another plan.';
  ctx.fillText(sub, 400, 288);
  // Stats card
  ctx.fillStyle = 'rgba(29,33,43,0.95)';
  rr(ctx, 400 - 210, 322, 420, 150, 12); ctx.fill();
  ctx.strokeStyle = '#4a3f2a'; ctx.lineWidth = 2; ctx.stroke();
  const rows = [
    ['Rounds fought', state.round],
    ['Damage dealt', state.stats.dealt],
    ['Damage taken', state.stats.taken],
    ['Foes defeated', state.stats.kills],
    ['Healing done', state.stats.heals],
  ];
  ctx.font = '15px system-ui, sans-serif';
  rows.forEach(([label, val], i) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = DIM;
    ctx.fillText(label, 400 - 170, 350 + i * 26);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(String(val), 400 + 170, 350 + i * 26);
    ctx.font = '15px system-ui, sans-serif';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText(
    victory && !finalMap ? 'Press Enter for Map 2 — heroes keep their wounds, healed +8'
      : 'Press Enter or R to play again',
    400, 522);
  ctx.textAlign = 'left';
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(8,10,15,0.88)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1d212b';
  rr(ctx, 240, 90, 800, 540, 14); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.font = '700 30px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOW TO PLAY — CINDER BANNER', W / 2, 140);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = '16px system-ui, sans-serif';
  const lines = [
    'Units act in SPEED order — watch the TURN ORDER bar. On a hero’s turn:',
    '1. Move: click a blue tile (or WASD/arrows + Enter). Blue = reachable,',
    '    the dotted line previews the path. Staying put is allowed.',
    '2. Act: click a red-ringed foe to attack — hover first to read the',
    '    damage forecast (damage, hit %, counterattack). Or press Q for',
    '    the hero’s ability, Space to wait, Esc to undo the move.',
    '',
    'Terrain matters: Pinewood gives +20 evade and +1 def but costs 2 to',
    'enter. High ground gives ranged units +1 range. Rivers and ruined',
    'walls block movement; arrows fly over them. Wayshrines heal 4 HP.',
    '',
    'Bram (knight) stuns with Shield Bash. Sella (archer) shoots 2–3 tiles',
    'and pierces defence. Ivo (mage) blasts a 3×3 Ember Nova — friendly',
    'fire included. Mira (cleric) heals 12 and cleanses poison.',
    '',
    'Hexer bolts poison (3/round). Hover any foe to see its threat range.',
    'Clear both maps to win. Heroes carry their wounds into map 2 (+8 heal).',
    '',
    'Keys: WASD/arrows cursor · Enter confirm · Q ability · Space wait',
    'Esc undo/cancel · H help · M mute · R restart',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 300, 186 + i * 24));
}
