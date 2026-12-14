# Cinder Banner

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/keen-falcon-67-8294/best-turn-based-tactics-game-20261213/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/keen-falcon-67-8294/best-turn-based-tactics-game-20261213/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

An original turn-based tactics game that plays offline in a desktop browser.
Four heroes of the Cinder Banner — Bram the knight, Sella the archer, Ivo the
ember mage and Mira the cleric — fight raiders across two maps: the Ford of
Pines, where a river funnels everyone through one crossing, and the Ruins of
the Old Banner, where Warlord Vex makes his stand.

Units act in speed order on a visible turn-order bar. Every hero moves on a
blue reachable range (terrain costs included), attacks at their own range
with a damage forecast that shows damage, hit chance, terrain cover and the
counterattack before you commit, and carries a cooldown ability: Shield Bash
stuns, Piercing Shot ignores defence and hits the foe behind, Ember Nova
blasts a 3×3 area (friendly fire included), Mending Light heals and cleanses
poison. Pinewood grants evade, high ground stretches ranged weapons,
wayshrines heal, hexer bolts poison, and hovering any foe reveals its threat
range. The enemy AI scores every tile it can reach — expected damage, kills,
cover, and not offering Bram a free flank. Heroes carry their wounds into
the second map; clear both to win, lose all four and the banner falls.

Controls: mouse click to move and attack; WASD/arrows move the cursor,
Enter confirms, Q ability, Space wait, Esc undo move, H help, M mute,
R restart.

Open `game/index.html` through any static server to play (`node serve.ts`).
No network requests, no external assets; sound is synthesized with WebAudio.
`main.ts` (Node 22) hands the game in: it copies `game/` and `screenshots/`
to the output and writes `dossier.json` with the vendored make.fun library.
