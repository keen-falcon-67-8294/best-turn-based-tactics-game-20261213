// Cinder Banner — enemy AI. Each foe scores every (tile, target) pair it can
// reach this turn and takes the best: expected damage, a bonus for a kill,
// a bonus for standing in cover, a penalty for ending next to Bram's sword.
// With nothing in range it advances on the nearest hero, preferring cover.

import { reachable, targetsFrom, forecast, terrainAt, dist, heroesAlive, key } from './state.js';

export function planFoeTurn(state, foe) {
  const tiles = [...reachable(state, foe).values()];
  let best = null;
  for (const tile of tiles) {
    const cover = terrainAt(state, tile.x, tile.y);
    for (const target of targetsFrom(state, foe, tile.x, tile.y)) {
      const ghost = { ...foe, x: tile.x, y: tile.y };
      const f = forecast(state, ghost, target);
      let score = (f.dmg * f.hit) / 100;
      if (f.lethal) score += 14;
      if (target.cls === 'cleric') score += 2.5;
      if (target.cls === 'mage' || target.cls === 'archer') score += 1.5;
      score += cover.evade / 20 + cover.def;
      if (f.counter) score -= (f.counter.dmg * f.counter.hit) / 160;
      // Don't end the turn offering a free flank to a healthy knight.
      for (const h of heroesAlive(state)) {
        if (h.cls === 'knight' && Math.abs(h.x - tile.x) + Math.abs(h.y - tile.y) === 1) score -= 1.2;
      }
      if (!best || score > best.score) best = { score, tile, targetId: target.id };
    }
  }
  if (best) return { moveTo: best.tile, targetId: best.targetId };

  // Nothing in range: close the distance, hugging woods and high ground.
  const heroes = heroesAlive(state);
  let bestTile = tiles[0], bestScore = -Infinity;
  for (const tile of tiles) {
    const nearest = Math.min(...heroes.map((h) => Math.abs(h.x - tile.x) + Math.abs(h.y - tile.y)));
    const cover = terrainAt(state, tile.x, tile.y);
    const score = -nearest * 2 + cover.evade / 25 + cover.def * 0.6 - tile.cost * 0.05;
    if (score > bestScore) { bestScore = score; bestTile = tile; }
  }
  return { moveTo: bestTile, targetId: null };
}

export { key, dist };
