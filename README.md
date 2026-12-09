# GravityQuest

Browser roguelike where flipping gravity is the core verb: hold to charge a flip,
the floor becomes the ceiling, loot rains upward, and everything chasing you is
suddenly walking overhead.

## Status

All 25 steps of the build plan are complete: repo scaffold, deterministic seeded
RNG, level generator, gravity/physics model with flux field, sustained-input flip
charge (Inertia), loot physics, enemy patrol/chase/damage, flux-coupled combat
and scoring, run loop with floor progression and CLI, autopilot bot, the Canvas
renderer (camera, tilemap, entities, gravity-flip screen roll animation, HUD with
Inertia charge meter and live Flux readout), the plugin API boundary (typed
session interface, event emitter, JSON serialization), the balance sweep
(`npm run balance` runs 10 seeds headlessly, tunes survivability constants, and
writes `balance-report.json` with balance gates: no unwinnable seeds, a bot win
rate in the challenging 30-70% band, and median flips-per-run above 1), final QA
(full suite green, `tsc --noEmit` and `npm run lint` clean, no scratch files),
this README, balance tightening so the bot's win rate lands in the challenging
30-60% band, typed `SnapshotValidationError` on malformed save/restore input, and
a dev script that opens the browser automatically (`vite --open`).

## Run it locally

```bash
npm install
npm run dev      # opens the game shell at http://localhost:5173
npm test         # vitest run (full test suite)
npm run lint     # eslint (incl. DOM-free guard on src/core)
npm run build    # type-check + production build to dist/
npm run sim -- --seed 7 --ticks 5000   # headless run summary
npm run balance                            # balance sweep (writes balance-report.json)
npm run balance -- --seeds 20 --ticks 8000 # custom sweep size / tick budget
```

## Controls and the hold-to-flip rule

| Input | Action |
| --- | --- |
| ← / → or A / D | Move |
| Hold SPACE or F (or press-and-hold the canvas) | Charge Inertia |
| Release SPACE / F | Commit a gravity flip (only if enough charge is banked) |
| P or Esc | Pause / resume |
| R | Restart (with optional seed input) |

**The hold-to-flip rule:** gravity is never flipped by a tap. Holding the flip
key accumulates Inertia charge; a single isolated tap produces no flip at all.
Committing a flip spends charge, and charge refills only by moving, looting, or
surviving a hit — so flipping is a resource decision, not a spammable button.
This is enforced in `src/core/flip.ts` and verified across 8 seeds in
`tests/flip.test.ts`.

## Architecture

```
            ┌─────────────────────────────────────────────┐
            │  src/core  (pure simulation, zero DOM)      │
            │  createRun · applyInput · stepRun · bot     │
            │  createSession · events · serialize         │
            └────────▲───────────────────────▲────────────┘
                     │ input(action, heldMs) │ getState() / events
            ┌────────┴────────┐     ┌────────┴────────────┐
            │  src/shell      │     │  src/render         │
            │  keyboard/      │     │  Canvas 2D: camera, │
            │  pointer, pause,│────▶│  tilemap, entities, │
            │  restart, HUD   │     │  flip roll, HUD     │
            └────────▲────────┘     └─────────────────────┘
                     │
            ┌────────┴────────┐     ┌─────────────────────┐
            │  src/main.ts +  │     │  src/cli            │
            │  index.html     │     │  sim · balance      │
            │  (browser boot) │     │  (headless Node)    │
            └─────────────────┘     └─────────────────────┘
```

The core never touches the DOM; every host (browser shell, CLI, bot, or a
future plugin) supplies its own input mapping and rendering surface.

- `src/core` — pure simulation, zero DOM/canvas/window references. Runs
  identically in Node (tests, CLI, bot) and the browser. Public API:
  `createRun(seed)`, `applyInput(run, action, heldMs)`, `stepRun(run)`,
  `summarizeRun(run)`, plus the autopilot bot (`createBotState`, `botStep`,
  `runBot`), the plugin session API (`createSession`, `restoreSession`), the
  event emitter (`createEmitter`), and JSON serialization (`getState`,
  `loadState`, `serializeRun`, `deserializeRun`).
- `src/render` — Canvas 2D renderer: camera with smooth follow, tilemap
  rendering, entity drawing (player, enemies, loot, exit portal), gravity-flip
  screen roll animation, and HUD (Inertia charge meter, Flux readout, score,
  floor, HP). Exports `createRendererState`, `renderFrame`, `updateCamera`.
- `src/cli` — headless entry points: `sim.ts` (run summary) and `balance.ts`
  (seed sweep writing `balance-report.json`).
- `src/shell` — browser shell adapter over the core API: keyboard/pointer
  input mapping, fixed-timestep loop, pause/resume, restart (with seed input),
  seed display, and a flip-history replay panel. Created via
  `createShell(options)` so it can be driven headlessly in jsdom tests.
- `src/main.ts` + `index.html` — thin bootstrap that wires the shell to the
  page chrome. Controls: ←/→ or A/D move, hold SPACE/F (or press-and-hold the
  canvas) to charge Inertia and release to flip, P/Esc pause, R restart.

## Tests

```bash
npm test                          # everything (160 tests, 14 files)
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
npm run test -- shell-smoke       # browser shell jsdom smoke test
npm run test -- plugin-api        # plugin API boundary (DOM-free verification)
npm run test -- validate          # snapshot input validation (typed errors)
npm run test -- balance           # balance CLI helpers and gate logic
```

## Becoming a plugin (gravityquest-core)

`src/core` has zero DOM, canvas, or window references and exposes a stable
public API. The plugin boundary is frozen at step 18: the core simulation is
verified DOM-free (a full run completes with `window`, `document`, and
`navigator` deleted), and the typed session interface (`createSession`,
`restoreSession`) plus the event emitter (`createEmitter`) and JSON
serialization (`getState`, `loadState`, `serializeRun`, `deserializeRun`) are
the stable surface any host should depend on.

To wrap GravityQuest as a plugin:

1. Publish `src/core` as a package (`gravityquest-core`) with typed
   declarations (`tsc --emitDeclarationOnly`).
2. Any host — VS Code panel, Obsidian pane, browser extension, chat bot,
   terminal TUI — creates a session with `createSession(seed)`, drives it
   through `input(action, heldMs)` and `step()`, reads state with
   `getState()` or `getSummary()`, and subscribes to simulation events
   (`flip`, `lootLanded`, `enemyFlipped`, `damage`, `runEnd`) with
   `on(type, listener)`. The session can be serialized to JSON with
   `serialize()` and restored with `restoreSession(json)` for save/load,
   network play, or replay. Malformed or wrong-shape JSON input throws a
   typed `SnapshotValidationError` (naming the offending field path) instead
   of a raw TypeError, so hosts can safely restore untrusted save data.
3. The host supplies its own input mapping (calling `session.input`) and
   rendering surface (reading `session.getState()`), and can drive runs
   headlessly in Node for server-side or CI use, exactly like `src/shell`
   and `src/cli` do.