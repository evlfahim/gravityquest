/**
 * GravityQuest run serialization: getState / loadState JSON boundary.
 *
 * The plugin API exposes a run as plain JSON: `getState(run)` returns a
 * structured-clone-safe snapshot (typed arrays become plain arrays), and
 * `loadState(json)` rebuilds a live RunState that steps identically to the
 * original. Round-tripping is exact: step(loadState(getState(run))) matches
 * step(run) tick for tick.
 *
 * Pure data, zero DOM.
 */

import {
  type RunState,
} from './index';
import { type Level } from './level';
import { type PhysicsState, type GravitySign } from './physics';
import { type InertiaState } from './flip';
import { type LootState } from './loot';
import { type EnemyState, type PlayerHealth } from './enemies';
import { type ScoreState } from './combat';
import { validateRunSnapshot, parseRunSnapshot, SnapshotValidationError } from './validate';

/** JSON-safe snapshot of a run (no typed arrays, no functions). */
export interface RunSnapshot {
  seed: number;
  tick: number;
  level: LevelSnapshot;
  physics: PhysicsSnapshot;
  inertia: InertiaState;
  moveDir: -1 | 0 | 1;
  loot: LootState;
  enemies: EnemyState;
  health: PlayerHealth;
  score: ScoreState;
  floor: number;
  floorsCleared: number;
  status: RunState['status'];
  cause: RunState['cause'];
}

/** JSON-safe snapshot of a level (grid as plain number array). */
export interface LevelSnapshot {
  seed: number;
  width: number;
  height: number;
  grid: number[];
  rooms: Level['rooms'];
  ledges: Level['ledges'];
  ceilingAnchors: Level['ceilingAnchors'];
  exit: Level['exit'];
  spawn: Level['spawn'];
}

/** JSON-safe snapshot of physics state (flux values as plain array). */
export interface PhysicsSnapshot {
  gravity: GravitySign;
  player: PhysicsState['player'];
  flux: { width: number; height: number; values: number[] };
  lastFlipTick: number;
  lastImpactSpeed: number;
}

/**
 * Serialize a run to a JSON-safe snapshot. The result can be passed through
 * JSON.stringify/JSON.parse and back into loadState without loss.
 */
export function getState(run: RunState): RunSnapshot {
  return {
    seed: run.seed,
    tick: run.tick,
    level: {
      seed: run.level.seed,
      width: run.level.width,
      height: run.level.height,
      grid: Array.from(run.level.grid),
      rooms: run.level.rooms.map((r) => ({ ...r })),
      ledges: run.level.ledges.map((l) => ({ ...l })),
      ceilingAnchors: run.level.ceilingAnchors.map((a) => ({ ...a })),
      exit: { ...run.level.exit },
      spawn: { ...run.level.spawn },
    },
    physics: {
      gravity: run.physics.gravity,
      player: { ...run.physics.player },
      flux: {
        width: run.physics.flux.width,
        height: run.physics.flux.height,
        values: Array.from(run.physics.flux.values),
      },
      lastFlipTick: run.physics.lastFlipTick,
      lastImpactSpeed: run.physics.lastImpactSpeed,
    },
    inertia: { ...run.inertia },
    moveDir: run.moveDir,
    loot: {
      items: run.loot.items.map((i) => ({ ...i })),
      collected: run.loot.collected,
    },
    enemies: {
      enemies: run.enemies.enemies.map((e) => ({ ...e })),
    },
    health: { ...run.health },
    score: { ...run.score },
    floor: run.floor,
    floorsCleared: run.floorsCleared,
    status: run.status,
    cause: run.cause,
  };
}

/**
 * Rebuild a live RunState from a JSON snapshot. The returned run steps
 * identically to the original: same physics, same loot, same enemies, same
 * score. The level grid is restored as a Uint8Array and the flux field as a
 * Float32Array so the simulation runs at full speed.
 */
export function loadState(snapshot: RunSnapshot): RunState {
  // Validate the snapshot shape first: malformed input (from JSON.parse of an
  // untrusted string, a truncated save file, or a wrong-shape object) throws a
  // clear SnapshotValidationError instead of a raw "Cannot read properties of
  // undefined" TypeError deep inside the rebuild below.
  validateRunSnapshot(snapshot);

  // Rebuild the level from the snapshot.
  const level: Level = {
    seed: snapshot.level.seed,
    width: snapshot.level.width,
    height: snapshot.level.height,
    grid: new Uint8Array(snapshot.level.grid),
    rooms: snapshot.level.rooms.map((r) => ({ ...r })),
    ledges: snapshot.level.ledges.map((l) => ({ ...l })),
    ceilingAnchors: snapshot.level.ceilingAnchors.map((a) => ({ ...a })),
    exit: { ...snapshot.level.exit },
    spawn: { ...snapshot.level.spawn },
  };

  // Rebuild physics state from the snapshot.
  const physics: PhysicsState = {
    gravity: snapshot.physics.gravity,
    player: { ...snapshot.physics.player },
    flux: {
      width: snapshot.physics.flux.width,
      height: snapshot.physics.flux.height,
      values: new Float32Array(snapshot.physics.flux.values),
    },
    lastFlipTick: snapshot.physics.lastFlipTick,
    lastImpactSpeed: snapshot.physics.lastImpactSpeed,
  };

  // Rebuild inertia state.
  const inertia: InertiaState = { ...snapshot.inertia };

  // Rebuild loot state.
  const loot: LootState = {
    items: snapshot.loot.items.map((i) => ({ ...i })),
    collected: snapshot.loot.collected,
  };

  // Rebuild enemy state.
  const enemies: EnemyState = {
    enemies: snapshot.enemies.enemies.map((e) => ({ ...e })),
  };

  // Rebuild health and score.
  const health: PlayerHealth = { ...snapshot.health };
  const score: ScoreState = { ...snapshot.score };

  return {
    seed: snapshot.seed,
    tick: snapshot.tick,
    level,
    physics,
    inertia,
    moveDir: snapshot.moveDir,
    loot,
    enemies,
    health,
    score,
    floor: snapshot.floor,
    floorsCleared: snapshot.floorsCleared,
    status: snapshot.status,
    cause: snapshot.cause,
  };
}

/**
 * Serialize a run to a JSON string (for storage, network transfer, or replay).
 * Uses JSON.stringify on the snapshot from getState.
 */
export function serializeRun(run: RunState): string {
  return JSON.stringify(getState(run));
}

/**
 * Deserialize a run from a JSON string. Uses JSON.parse and loadState.
 * Throws if the string is not valid JSON or does not match the expected shape.
 */
export function deserializeRun(json: string): RunState {
  // Parse + validate in one step: malformed JSON or a wrong-shape snapshot
  // throws SnapshotValidationError (with the offending field path), never a
  // raw TypeError.
  const snapshot = parseRunSnapshot(json) as unknown as RunSnapshot;
  return loadState(snapshot);
}

export { SnapshotValidationError };