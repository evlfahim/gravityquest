# GravityQuest

Browser roguelike where flipping gravity is the core verb: hold to charge a flip,
the floor becomes the ceiling, loot rains upward, and everything chasing you is
suddenly walking overhead.

## Status

Steps 1–16 of the build plan are complete: repo scaffold, deterministic seeded
RNG, level generator, gravity/physics model with flux field, sustained-input flip
charge (Inertia), loot physics, enemy patrol/chase/damage, flux-coupled combat
and scoring, run loop with floor progression and CLI, autopilot bot, and the
Canvas renderer (camera, tilemap, entities, gravity-flip screen roll animation,
HUD with Inertia charge meter and live Flux readout).

## Run it locally

```bash
npm install
npm run dev      # opens the game shell at http://localhost:5173
npm test         # vitest run (full test suite)
npm run build    # type-check + production build to dist/
npm run sim -- --seed 7 --ticks 5000   # headless run summary
npm run balance                            # balance sweep
```

## Architecture

- `src/core` — pure simulation, zero DOM/canvas/window references. Runs
  identically in Node (tests, CLI, bot) and the browser. Public API:
  `createRun(seed)`, `applyInput(run, action, heldMs)`, `stepRun(run)`,
  `summarizeRun(run)`, plus the autopilot bot (`createBotState`, `botStep`,
  `runBot`).
- `src/render` — Canvas 2D renderer: camera with smooth follow, tilemap
  rendering, entity drawing (player, enemies, loot, exit portal), gravity-flip
  screen roll animation, and HUD (Inertia charge meter, Flux readout, score,
  floor, HP). Exports `createRendererState`, `renderFrame`, `updateCamera`.
- `src/cli` — headless entry points: `sim.ts` (run summary) and `balance.ts`
  (seed sweep writing `balance-report.json`).
- `src/main.ts` + `index.html` — thin browser shell adapter over the core API.

## Tests

```bash
npm test                          # everything (109 tests, 10 files)
npm run test -- core              # scaffold smoke test
npm run test -- generator         # RNG + level generator determinism
npm run test -- physics           # gravity vector, flux field, fixed-dt step
npm run test -- flip              # sustained-input flip charge (Inertia)
npm run test -- loot              # loot gravity inheritance + resting side
npm run test -- enemies           # enemy patrol, chase, damage
npm run test -- combat            # flux-coupled damage and scoring
npm run test -- run               # run loop, floor progression, CLI
npm run test -- bot               # autopilot bot (3/5 seeds reach exit)
npm run test -- render-smoke      # Canvas renderer jsdom smoke test
```