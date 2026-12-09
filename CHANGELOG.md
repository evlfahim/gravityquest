# Changelog

All notable changes to GravityQuest are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-09

Initial release. A browser roguelike where flipping gravity is the core verb.

### Added

- **Gravity-as-verb core simulation** — a single gravity vector per run that the
  player commits to flipping; the whole world (player, loot, enemies, dust,
  projectiles) re-solves against it. Pure TypeScript, zero DOM, fixed-dt step,
  identical in Node and the browser.
- **Sustained-input flip charge (Inertia)** — holding the flip key accumulates
  charge; a single tap never flips. Committed flips spend charge that refills
  only by moving, looting, or surviving a hit.
- **Gravity Flux field** — per-cell numeric flux magnitude that spikes in the
  player's active zone during a flip and decays over ticks; damage, loot
  ejection speed, and score multipliers are coupled to it.
- **Upward loot physics** — items inherit the current gravity vector, fall to
  the ceiling after a flip, settle on the opposite surface, and are collectible
  only from their resting side.
- **Ceiling-walker enemies** — surface-bound patrol/chase state machine; enemies
  always stand on the face opposite gravity, reverse at ledge edges and walls,
  detect and chase the player within range, and deal contact damage.
- **Flip-combo scoring** — chaining flips, catches, and loft slams within a flux
  window builds a multiplier that decays when gravity settles; loft slams,
  falling debris, and combo damage all scale from Flux magnitude.
- **Deterministic seeded runs** — seed + tick-count reproduce a run exactly,
  with a replay log of every input and flip.
- **Level generator** — rooms, ledges, ceiling anchors, and exit portal as pure
  data; identical map hashes for the same seed.
- **Run loop** — floor progression, exit portal, death, and run summary.
- **Headless CLI** — `npm run sim -- --seed 7 --ticks 5000` prints a run summary.
- **Autopilot bot** — BFS pathfinding to the exit portal with gravity-flip
  handling, stuck detection, enemy avoidance, and Inertia charge management;
  proves generated floors are solvable (3/5 seeds reach the exit in tests).
- **Balance sweep** — `npm run balance` runs N seeds headlessly and writes
  `balance-report.json` with gates: no unwinnable seeds, bot win rate in the
  challenging 30–60% band, median flips-per-run above 1.
- **Canvas 2D renderer** — camera with smooth follow, tilemap, entities,
  gravity-flip screen roll animation, and HUD (Inertia charge meter, live Flux
  readout, score, floor, HP).
- **Browser shell** — keyboard/pointer input, pause/resume, restart with seed
  input, seed display, and a flip-history replay panel; `npm run dev` opens the
  browser automatically (`vite --open`).
- **Plugin API boundary** — typed session interface (`createSession`,
  `restoreSession`), event emitter (`flip`, `lootLanded`, `enemyFlipped`,
  `damage`, `runEnd`), and JSON serialization (`getState`, `loadState`,
  `serializeRun`, `deserializeRun`); verified DOM-free with `window`,
  `document`, and `navigator` deleted.
- **Typed snapshot validation** — malformed save/restore JSON throws
  `SnapshotValidationError` naming the offending field path instead of a raw
  TypeError.
- **Test suite** — 160 tests across 14 files (generator determinism, physics,
  flip charge, loot, enemies, combat, run loop, bot, renderer and shell jsdom
  smoke tests, plugin API, validation, balance gates). Zero runtime
  dependencies.