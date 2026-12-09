# GravityQuest

Browser roguelike where flipping gravity is the core verb: hold to charge a flip,
the floor becomes the ceiling, loot rains upward, and everything chasing you is
suddenly walking overhead.

## Status

Steps 1–5 of the build plan are complete: repo scaffold (TypeScript strict,
Vite, Vitest, npm scripts, `src/core` / `src/render` / `src/cli` folders), a
deterministic seeded RNG (`src/core/rng.ts`, mulberry32), a pure-data level
generator (`src/core/level.ts`), the gravity/physics model
(`src/core/physics.ts`), the sustained-input flip charge (`src/core/flip.ts`),
and loot physics (`src/core/loot.ts`): loot inherits the run's gravity vector,
falls upward after a flip, settles on the opposite surface, and is collectible
only from its resting side. Enemies, bot, renderer, and CLI land in later steps.

## Run it locally

```bash
npm install
npm run dev      # opens the game shell at http://localhost:5173
npm test         # vitest run (full test suite)
npm run build    # type-check + production build to dist/
npm run sim -- --seed 7 --ticks 5000   # headless run summary (step 8)
npm run balance                            # balance sweep (step 13)
```

## Architecture

- `src/core` — pure simulation, zero DOM/canvas/window references. Runs
  identically in Node (tests, CLI, bot) and the browser. Public API:
  `createRun(seed)`, plus `step`/`input`/`getState`/`loadState` and an event
  emitter as later steps add them.
- `src/render` — rendering helpers and (step 10) the Canvas renderer.
- `src/cli` — headless entry points: `sim.ts` (run summary) and `balance.ts`
  (seed sweep writing `balance-report.json`).
- `src/main.ts` + `index.html` — thin browser shell adapter over the core API.

## Tests

```bash
npm test                          # everything
npm run test -- core              # filter by name
npm run test -- generator         # RNG + level generator determinism
npm run test -- physics           # gravity vector, flux field, fixed-dt step
npm run test -- flip              # sustained-input flip charge (Inertia)
npm run test -- loot              # loot gravity inheritance + resting side
```