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
- [x] 1. Scaffold the repo: TypeScript strict tsconfig, Vite, Vitest, npm scripts (test, build, dev, sim, balance), src/core + src/render + src/cli folders, and one trivial passing test; verify with `npm test`.
- [x] 2. Implement the deterministic seeded RNG and the level generator (rooms, ledges, ceiling anchors, exit portal) as pure data with no rendering; verify with `npm run test -- generator` asserting identical map hashes for the same seed across 5 seeds.
- [x] 3. Implement the gravity vector model and fixed-dt physics step, including the per-cell Gravity Flux numeric field and its decay; verify with `npm run test -- physics` asserting |flux| inside the player's active zone exceeds a meaningful threshold immediately after a committed flip.
- [x] 4. Implement the sustained-input flip charge (Inertia): holding accumulates, a single tap produces no flip, committing spends charge, charge refills from movement/loot/hits; verify with `npm run test -- flip` asserting across 8 seeds that isolated taps never change gravity.
- [x] 5. Implement loot physics: items inherit the current gravity vector, fall upward after a flip, settle on the opposite surface, and are collectible only from their resting side; verify with `npm run test -- loot` asserting resting side flips with the gravity sign.
- [x] 6. Fix the enemy grounded-side logic and test expectations: ensure groundedSide equals the inverse of gravity sign (i.e., groundedSide === -gravity), fix tests/enemies.test.ts to assert groundedSide === 1 when gravity is -1 and groundedSide === -1 when gravity is 1, and increase settle ticks to 600+ so enemies have time to fall and land after a flip; verify with `npm run test -- enemies` asserting all grounded-side assertions pass.
- [x] 7. Implement enemy patrol state machine: enemies walk back and forth on their grounded surface, reverse direction at ledge edges or walls, and transition to chase state when the player is within detection range (Manhattan distance ≤ threshold); add patrol-specific tests verifying enemies stay on their surface while patrolling and reverse at boundaries; verify with `npm run test -- enemies` asserting patrol behavior tests pass.
- [x] 8. Implement enemy chase state and damage: enemies move toward the player's x-position while chasing, deal damage on contact, and revert to patrol when the player leaves detection range; wire enemy damage into the step loop; add chase-state tests verifying enemies approach the player and deal damage; verify with `npm run test -- enemies` asserting chase and damage tests pass.
- [x] 9. Finalize enemy integration and full-suite verification: ensure enemies are spawned in createRun, updated in stepRun, and re-exported from src/core/index.ts; run the full test suite to confirm no regressions; verify with `npm run test` asserting all tests pass and `tsc --noEmit` is clean.
- [x] 10. Implement damage and scoring coupling: loft slams, falling debris, and flip-combo multipliers all scale from Gravity Flux magnitude; verify with `npm run test -- combat` asserting damage and score deltas are zero when flux is below threshold and positive above it.
- [x] 11. Implement the run loop (floor progression, exit portal, death, run summary) plus a headless CLI: `npm run sim -- --seed 7 --ticks 5000` prints a run summary; verify the command exits 0 and prints a summary line.
- [!] 12. Implement a pathfinding autopilot bot in src/core/bot.ts that uses BFS/A* on the tile grid to navigate from the player's position to the exit portal, handling gravity flips when the exit is on the opposite surface, and verify with `npm run test -- bot` asserting the bot reaches the exit on at least 1 of 5 seeds.
- [x] 13. Enhance the autopilot bot to handle edge cases: stuck detection (no position change for N ticks triggers re-pathfinding or oscillation), enemy avoidance (prefer paths away from enemy patrol routes), and charge management (ensure enough inertia is banked before committing a flip); verify with `npm run test -- bot` asserting the bot reaches the exit on at least 3 of 5 seeds.
- [x] 14. Add a bot test file tests/bot.test.ts that runs 5 seeds with a tick budget, asserts at least 3 reach the exit (outcome !== 'DEAD'), and verifies determinism (same seed produces same outcome); run `npm run test -- bot` and confirm all assertions pass.
- [x] 15. Final integration: export the bot from src/core/index.ts, ensure it only uses the public input API (createRun, stepRun, applyInput, getState), run the full test suite with `npm test` confirming no regressions, and verify `tsc --noEmit` is clean.
- [x] 16. Build the Canvas renderer: camera, tilemap, entities, gravity-flip screen roll animation, and a HUD showing the Inertia charge meter and live Flux readout; verify with `npm run build` and a jsdom smoke test via `npm run test -- render-smoke`.
- [x] 17. Wire the browser shell as a thin adapter over the core API: keyboard/pointer input, pause, restart, seed display, and a flip-history replay panel; verify with `npm run build && npm run test -- shell-smoke`.
- [x] 18. Extract and freeze the plugin boundary: confirm src/core imports no DOM globals, add typed public API plus getState/loadState JSON serialization and the event emitter; verify with `npm run test -- plugin-api` asserting a full run completes with DOM globals deleted.
- [x] 19. Add the balance sweep: run N seeds headlessly, tune charge rate, flux decay, and enemy speed, and write balance-report.json; verify with `npm run balance` asserting no seed is unwinnable and median flips-per-run is above 1.
- [x] 20. Run final QA: execute the full test suite, delete scratch/probe files, confirm no truncated or empty source files, and check every headline deliverable (flip charge, flux coupling, upward loot, ceiling enemies, bot, CLI, renderer, plugin API) is present; verify with `npm test && npm run lint`.
- [x] 21. Write the README: how to run it locally, controls and the hold-to-flip rule, architecture diagram of core vs shell, the test commands, and a step-by-step section on turning it into a plugin via gravityquest-core; verify with `test -s README.md && grep -qi plugin README.md`.
- [x] 22. Tighten balance so the autopilot bot's win rate lands in a challenging range (~30-60%) by raising enemy speed/damage and cutting Inertia charge refill rates, then re-run the sweep to confirm the gates still pass meaningfully.
- [x] 23. Validate input shape in restoreSession/loadState and throw a clear typed error instead of a raw 'Cannot read properties of undefined' TypeError on malformed JSON.
- [x] 24. Add --open to the dev script (or correct the README) so the browser actually opens on npm run dev as documented.
- [ ] 25. Update README Status to reflect completed steps 20-21 and mark plan step 12 done to remove the bookkeeping inconsistencies.
