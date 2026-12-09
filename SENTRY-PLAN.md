# GravityQuest

> A browser roguelike where gravity is the only verb you truly control: hold to charge a flip, and the floor becomes the ceiling, loot rains upward, and everything that was chasing you is suddenly walking overhead.

Task: GravityQuest: browser roguelike where flipping gravity reorients the floor, loot falls upward and enemies walk the ceiling; better than generic roguelikes by making gravity the core verb instead of a pickup #game #web _(idea from Jarvis)_

## Why it is better than what exists
- Generic tile roguelikes (Brogue/ADOM-style) where gravity is scenery and 'falling rock' is a hazard, not a mechanic
- NetHack/DCSS, where falling is a one-off environmental rule rather than a player-reorientable world axis
- Noita, which has real per-pixel physics but no roguelike run structure or deliberate gravity inversion as progression
- Action roguelites (Hades-like) that offer fast combat but no spatial reorientation puzzle
- Canvas/Vite platformer templates that ship movement + a tilemap and stop there

## Features
- Gravity-as-verb core: a single gravity vector per run that the player commits to flipping, with the whole world (player, loot, enemies, dust, projectiles) re-solving against it
- Sustained-input flip charge: holding the flip key accumulates Inertia; a single tap never flips, and each committed flip spends charge that refills only by moving, looting, or surviving a hit — so flipping is a resource decision, not a spammable button
- Gravity Flux field: every cell carries a numeric flux magnitude that spikes in the player's active zone during a flip and decays over ticks; damage, loot ejection speed, and score multipliers are all coupled to it
- Upward loot: items inherit the inverted gravity vector, fall to the ceiling, and can only be collected by flipping under them — treasure is literally above you
- Ceiling walkers: enemies are surface-bound and always stand on the face opposite gravity, so a flip relocates the entire threat board and can drop predators onto your head or strand them
- Flip-combo scoring: chaining flips, catches, and loft slams within a flux window builds a multiplier that decays when gravity settles
- Deterministic seeded runs: seed + tick-count reproduce a run exactly, with a replay log of every input and flip for debugging and sharing
- Headless autopilot bot that plays the run in Node to prove every generated floor is solvable before it ships to the browser
- Balance sweep script that runs N seeds headlessly and writes balance-report.json (win rate, deaths by cause, flips per run)
- Zero runtime dependencies, no server, no paid services: `npm run dev` opens the game locally

## Stack
TypeScript + Node 20, Vite for the browser shell, Canvas 2D renderer, Vitest for tests, plain JSON for run state; core simulation is DOM-free and runs identically in Node (tests, CLI, bot) and the browser

## Becoming a plugin
Core logic lives in src/core with zero DOM, canvas, or window references and exposes a stable API: createRun(seed), step(dt), input(action, heldMs), getState()/loadState(json), and an event emitter (flip, lootLanded, enemyFlipped, damage, runEnd). The browser shell is only an adapter that maps keyboard/pointer events to input() and paints getState(). To wrap as a plugin, publish src/core as a package (gravityquest-core) with typed declarations; any host (VS Code panel, Obsidian pane, browser extension, chat bot, terminal TUI) supplies its own input mapping and rendering surface, and can drive runs headlessly in Node for server-side or CI use.

## Steps
- [ ] 1. Scaffold the repo: TypeScript strict tsconfig, Vite, Vitest, npm scripts (test, build, dev, sim, balance), src/core + src/render + src/cli folders, and one trivial passing test; verify with `npm test`.
- [ ] 2. Implement the deterministic seeded RNG and the level generator (rooms, ledges, ceiling anchors, exit portal) as pure data with no rendering; verify with `npm run test -- generator` asserting identical map hashes for the same seed across 5 seeds.
- [ ] 3. Implement the gravity vector model and fixed-dt physics step, including the per-cell Gravity Flux numeric field and its decay; verify with `npm run test -- physics` asserting |flux| inside the player's active zone exceeds a meaningful threshold immediately after a committed flip.
- [ ] 4. Implement the sustained-input flip charge (Inertia): holding accumulates, a single tap produces no flip, committing spends charge, charge refills from movement/loot/hits; verify with `npm run test -- flip` asserting across 8 seeds that isolated taps never change gravity.
- [ ] 5. Implement loot physics: items inherit the current gravity vector, fall upward after a flip, settle on the opposite surface, and are collectible only from their resting side; verify with `npm run test -- loot` asserting resting side flips with the gravity sign.
- [ ] 6. Implement enemies as surface-bound agents that always stand on the face opposite gravity, with patrol and chase states; verify with `npm run test -- enemies` asserting grounded side equals the inverse of the gravity sign for every enemy after each flip.
- [ ] 7. Implement damage and scoring coupling: loft slams, falling debris, and flip-combo multipliers all scale from Gravity Flux magnitude; verify with `npm run test -- combat` asserting damage and score deltas are zero when flux is below threshold and positive above it.
- [ ] 8. Implement the run loop (floor progression, exit portal, death, run summary) plus a headless CLI: `npm run sim -- --seed 7 --ticks 5000` prints a run summary; verify the command exits 0 and prints a summary line.
- [ ] 9. Implement the headless autopilot bot that plays a run using only the public input API; verify with `npm run test -- bot` asserting the bot reaches the exit on at least 3 of 5 seeds.
- [ ] 10. Build the Canvas renderer: camera, tilemap, entities, gravity-flip screen roll animation, and a HUD showing the Inertia charge meter and live Flux readout; verify with `npm run build` and a jsdom smoke test via `npm run test -- render-smoke`.
- [ ] 11. Wire the browser shell as a thin adapter over the core API: keyboard/pointer input, pause, restart, seed display, and a flip-history replay panel; verify with `npm run build && npm run test -- shell-smoke`.
- [ ] 12. Extract and freeze the plugin boundary: confirm src/core imports no DOM globals, add typed public API plus getState/loadState JSON serialization and the event emitter; verify with `npm run test -- plugin-api` asserting a full run completes with DOM globals deleted.
- [ ] 13. Add the balance sweep: run N seeds headlessly, tune charge rate, flux decay, and enemy speed, and write balance-report.json; verify with `npm run balance` asserting no seed is unwinnable and median flips-per-run is above 1.
- [ ] 14. Run final QA: execute the full test suite, delete scratch/probe files, confirm no truncated or empty source files, and check every headline deliverable (flip charge, flux coupling, upward loot, ceiling enemies, bot, CLI, renderer, plugin API) is present; verify with `npm test && npm run lint`.
- [ ] 15. Write the README: how to run it locally, controls and the hold-to-flip rule, architecture diagram of core vs shell, the test commands, and a step-by-step section on turning it into a plugin via gravityquest-core; verify with `test -s README.md && grep -qi plugin README.md`.
