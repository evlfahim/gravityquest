# GravityQuest

A browser roguelike where gravity is the only verb you truly control: hold to charge a flip, the floor becomes the ceiling, loot rains upward, and everything that was chasing you is suddenly walking overhead.

![GravityQuest on desktop](docs/screenshots/desktop.png)
![GravityQuest on mobile](docs/screenshots/mobile.png)

## Why it's better than the alternatives

| Game | Gravity there | GravityQuest |
| --- | --- | --- |
| **Brogue / ADOM-style tile roguelikes** | Scenery; "falling rock" is a hazard, not a mechanic | Gravity is the core verb: every system (loot, enemies, damage, score) re-solves against it |
| **NetHack / DCSS** | A one-off environmental rule | A committed, resource-managed action you reorient the whole world with |
| **Noita** | Real per-pixel physics, but no roguelike run structure | Full run structure (floors, portals, death, seeded runs) with deliberate gravity inversion as progression |
| **Hades-like action roguelites** | Not a mechanic | Fast combat *plus* a spatial reorientation puzzle: a flip relocates the entire threat board |
| **Canvas/Vite platformer templates** | Movement + a tilemap, then stop | 160 tests, an autopilot bot that proves floors are solvable, a balance sweep, and a DOM-free plugin API |

## Features

- **Gravity-as-verb core** — a single gravity vector per run that the player commits to flipping, with the whole world (player, loot, enemies, dust, projectiles) re-solving against it.
- **Sustained-input flip charge (Inertia)** — holding the flip key accumulates charge; a single tap never flips. Each committed flip spends charge that refills only by moving, looting, or surviving a hit — flipping is a resource decision, not a spammable button.
- **Gravity Flux field** — every cell carries a numeric flux magnitude that spikes in the player's active zone during a flip and decays over ticks; damage, loot ejection speed, and score multipliers are all coupled to it.
- **Upward loot** — items inherit the inverted gravity vector, fall to the ceiling, and can only be collected by flipping under them. Treasure is literally above you.
- **Ceiling walkers** — enemies are surface-bound and always stand on the face opposite gravity, so a flip can drop predators onto your head or strand them.
- **Flip-combo scoring** — chaining flips, catches, and loft slams within a flux window builds a multiplier that decays when gravity settles.
- **Deterministic seeded runs** — seed + tick-count reproduce a run exactly, with a replay log of every input and flip.
- **Headless autopilot bot** — plays the run in Node (BFS pathfinding, enemy avoidance, charge management) to prove every generated floor is solvable before it ships to the browser.
- **Balance sweep** — `npm run balance` runs N seeds headlessly and writes `balance-report.json` (win rate, deaths by cause, flips per run) with hard gates.
- **Zero runtime dependencies** — no server, no paid services. `npm run dev` opens the game locally.

## Install and run

Requires Node 20+.

```bash
npm install
npm run dev      # opens the game shell at http://localhost:5173
```

### Controls

| Input | Action |
| --- | --- |
| ← / → or A / D | Move |
| Hold SPACE or F (or press-and-hold the canvas) | Charge Inertia |
| Release SPACE / F | Commit a gravity flip (only if enough charge is banked) |
| P or Esc | Pause / resume |
| R | Restart (with optional seed input) |

**The hold-to-flip rule:** gravity is never flipped by a tap. Holding the flip key accumulates Inertia charge; a single isolated tap produces no flip at all. Committing a flip spends charge, and charge refills only by moving, looting, or surviving a hit. This is enforced in `src/core/flip.ts` and verified across 8 seeds in `tests/flip.test.ts`.

### Headless tools

```bash
npm run sim -- --seed 7 --ticks 5000    # headless run summary
npm run balance                          # balance sweep (writes balance-report.json)
npm run balance -- --seeds 20 --ticks 8000
```

## Tests

```bash
npm test                          # everything (160 tests, 14 files)
npm run lint                      # eslint (incl. DOM-free guard on src/core)
npm run build                     # type-check + production build to dist/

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

The core never touches the DOM; every host (browser shell, CLI, bot, or a plugin) supplies its own input mapping and rendering surface. The core simulation is verified DOM-free in `tests/plugin-api.test.ts` — a full run completes with `window`, `document`, and `navigator` deleted.

## Becoming a plugin (gravityquest-core)

`src/core` has zero DOM, canvas, or window references and exposes a stable public API — the plugin boundary is frozen and tested:

1. Publish `src/core` as a package (`gravityquest-core`) with typed declarations (`tsc --emitDeclarationOnly`).
2. Any host — VS Code panel, Obsidian pane, browser extension, chat bot, terminal TUI — creates a session with `createSession(seed)`, drives it through `input(action, heldMs)` and `step()`, reads state with `getState()` or `getSummary()`, and subscribes to simulation events (`flip`, `lootLanded`, `enemyFlipped`, `damage`, `runEnd`) with `on(type, listener)`.
3. Sessions serialize to JSON with `serialize()` and restore with `restoreSession(json)` for save/load, network play, or replay. Malformed or wrong-shape JSON throws a typed `SnapshotValidationError` (naming the offending field path) instead of a raw TypeError, so hosts can safely restore untrusted save data.
4. The host supplies its own input mapping (calling `session.input`) and rendering surface (reading `session.getState()`), and can drive runs headlessly in Node for server-side or CI use — exactly like `src/shell` and `src/cli` do.

## License

MIT