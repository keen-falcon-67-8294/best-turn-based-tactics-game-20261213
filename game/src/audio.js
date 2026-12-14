// Cinder Banner — tiny synthesized sound effects (WebAudio, no assets).
// Created lazily on the first user gesture; M mutes. Screenshot poses stay silent.

let ctx = null;
let muted = false;
let unlocked = false;
window.addEventListener('pointerdown', () => { unlocked = true; }, { once: true });
window.addEventListener('keydown', () => { unlocked = true; }, { once: true });

export function setMuted(v) { muted = v; }
export function isMuted() { return muted; }

function ensure() {
  if (!unlocked) return null;
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.06),
  move: () => { tone(220, 0.09, 'triangle', 0.05); tone(294, 0.09, 'triangle', 0.05, null, 0.08); },
  swing: () => tone(900, 0.12, 'sawtooth', 0.04, 240),
  bow: () => tone(1200, 0.16, 'sine', 0.07, 500),
  magic: () => { tone(520, 0.22, 'sine', 0.08, 1040); tone(780, 0.22, 'triangle', 0.05, 1560, 0.05); },
  hit: () => tone(140, 0.16, 'square', 0.09, 70),
  miss: () => tone(500, 0.14, 'sine', 0.05, 300),
  heal: () => { tone(523, 0.18, 'sine', 0.07); tone(659, 0.18, 'sine', 0.07, null, 0.1); tone(784, 0.26, 'sine', 0.07, null, 0.2); },
  die: () => tone(320, 0.4, 'triangle', 0.09, 60),
  turn: () => tone(440, 0.1, 'triangle', 0.05),
  victory: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, 'triangle', 0.09, null, i * 0.14)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.36, 'triangle', 0.09, null, i * 0.16)),
};
