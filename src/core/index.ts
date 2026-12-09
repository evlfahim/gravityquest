/**
 * GravityQuest core simulation.
 *
 * Zero DOM, canvas, or window references. This module must stay runnable
 * identically in Node (tests, CLI, bot) and in the browser shell.
 */

import { generateLevel, hashLevel, type Level } from './level';
import {
  createPhysicsState,
  stepPhysics,
  commitFlip,
  MOVE_SPEED,
  type PhysicsState,
} from './physics';
import {
  createInertiaState,
  holdFlip,
  releaseFlip,
  addMoveCharge,
  addHitCharge,
  addLootCharge,
  type InertiaState,
} from './flip';
import { createRng } from './rng';
import {
  createLootState,
  stepLoot,
  tryCollectLoot,
  type LootState,
} from './loot';
import {
  createEnemyState,
  stepEnemies,
  createPlayerHealth,
  resolveEnemyContact,
  reapDeadEnemies,
  HIT_INVULN_TICKS,
  type EnemyState,
  type PlayerHealth,
} from './enemies';
import {
  createScoreState,
  stepCombat,
  resolveLoftSlam,
  resolveDebrisImpact,
  scoreFlip,
  scoreLootCatch,
  type ScoreState,
} from './combat';

export const CORE_VERSION = '0.2.0';

export { createRng } from './rng';
export type { Rng } from './rng';
export { generateLevel, hashLevel, Tile } from './level';
export type { Level, Room, Ledge, CeilingAnchor, ExitPortal } from './level';
export {
  FIXED_DT,
  GRAVITY_ACCEL,
  MOVE_SPEED,
  FLUX_INJECT,
  FLUX_RADIUS,
  FLUX_DECAY,
  FLUX_THRESHOLD,
  createFluxField,
  createPhysicsState,
  isSolid,
  injectFlux,
  sampleFlux,
  activeZoneFlux,
  commitFlip,
  stepPhysics,
} from './physics';
export type { GravitySign, PlayerBody, FluxField, PhysicsState } from './physics';
export {
  INERTIA_MAX,
  INERTIA_CHARGE_RATE,
  INERTIA_MIN_HOLD_MS,
  INERTIA_FLIP_COST,
  INERTIA_MOVE_REGEN,
  INERTIA_HIT_REGEN,
  INERTIA_LOOT_REGEN,
  createInertiaState,
  holdFlip,
  releaseFlip,
  addMoveCharge,
  addHitCharge,
  addLootCharge,
} from './flip';
export type { InertiaState } from './flip';
export {
  LOOT_PICKUP_RADIUS,
  createLootState,
  stepLoot,
  tryCollectLoot,
} from './loot';
export type { LootState, LootItem, LootKind } from './loot';
export {
  PATROL_SPEED,
  CHASE_SPEED,
  CHASE_RADIUS,
  PLAYER_MAX_HP,
  CONTACT_DAMAGE,
  CONTACT_RADIUS,
  HIT_INVULN_TICKS,
  inDetectionRange,
  createEnemyState,
  stepEnemies,
  createPlayerHealth,
  resolveEnemyContact,
  reapDeadEnemies,
  ENEMY_MAX_HP,
} from './enemies';
export type { EnemyState, Enemy, EnemyMode, PlayerHealth } from './enemies';
export {
  SLAM_MIN_IMPACT_SPEED,
  SLAM_RADIUS,
  SLAM_BASE_DAMAGE,
  DEBRIS_BASE_DAMAGE,
  FLUX_SCALE,
  COMBO_WINDOW_TICKS,
  COMBO_BASE_SCORE,
  SLAM_BASE_SCORE,
  DEBRIS_BASE_SCORE,
  LOOT_BASE_SCORE,
  createScoreState,
  fluxActive,
  fluxScaledDamage,
  comboStep,
  decayCombo,
  resolveLoftSlam,
  resolveDebrisImpact,
  scoreLootCatch,
  scoreFlip,
  stepCombat,
} from './combat';
export type { ScoreState } from './combat';

/** Input actions the shell (or bot) can send to the core. */
export type InputAction =
  | 'flip' // sustained hold: heldMs > 0 accumulates charge, 0 releases
  | 'moveLeft'
  | 'moveRight'
  | 'moveStop';

/** Number of floors in a run: clearing the exit portal on the last floor wins. */
export const MAX_FLOORS = 5;

/**
 * Distance (in tiles) from the exit portal center within which touching the
 * portal advances the run to the next floor.
 */
export const EXIT_RADIUS = 1.5;

/** Run lifecycle status. */
export type RunStatus = 'running' | 'won' | 'lost';

/** Why a run ended (or 'none' while still running). */
export type RunCause = 'none' | 'death' | 'escaped';

/** Immutable snapshot of a run's outcome, printed by the CLI and used by tests. */
export interface RunSummary {
  seed: number;
  status: RunStatus;
  cause: RunCause;
  /** Total ticks simulated. */
  ticks: number;
  /** Current floor (1-based). */
  floor: number;
  /** Floors cleared via the exit portal. */
  floorsCleared: number;
  score: number;
  multiplier: number;
  flips: number;
  lootCollected: number;
  enemiesAlive: number;
  hp: number;
  maxHp: number;
  damageTaken: number;
  hits: number;
  slams: number;
  debrisHits: number;
  /** Hash of the level the run ended on (determinism checks). */
  levelHash: string;
}

/**
 * Derive the level seed for a floor deterministically from the run seed and
 * the floor number. Floor 1 always uses the run seed itself.
 */
export function deriveFloorSeed(seed: number, floor: number): number {
  if (floor === 1) return seed;
  return (Math.imul(seed, 0x9e3779b1) ^ Math.imul(floor, 0x85ebca6b)) >>> 0;
}

/** Minimal run state; expanded by later steps (loot, enemies, scoring). */
export interface RunState {
  seed: number;
  tick: number;
  level: Level;
  physics: PhysicsState;
  inertia: InertiaState;
  /** Horizontal intent: -1, 0, or 1 (set by move input, applied each tick). */
  moveDir: -1 | 0 | 1;
  /** Loot items in the level, inheriting the gravity vector. */
  loot: LootState;
  /** Surface-bound enemies standing on the face opposite gravity. */
  enemies: EnemyState;
  /** Player health: hit points, invulnerability frames, damage tally. */
  health: PlayerHealth;
  /** Score + flip-combo multiplier state, coupled to the Gravity Flux field. */
  score: ScoreState;
  /** Current floor, 1-based. */
  floor: number;
  /** Floors cleared via the exit portal. */
  floorsCleared: number;
  /** Run lifecycle status. */
  status: RunStatus;
  /** Why the run ended ('none' while running). */
  cause: RunCause;
}

/** Create a fresh run for a deterministic seed. */
export function createRun(seed: number): RunState {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  const level = generateLevel(seed);
  return {
    seed,
    tick: 0,
    level,
    physics: createPhysicsState(level),
    inertia: createInertiaState(),
    moveDir: 0,
    loot: createLootState(level, createRng(seed ^ 0x10019)),
    enemies: createEnemyState(level, createRng(seed ^ 0x5eed5)),
    health: createPlayerHealth(),
    score: createScoreState(),
    floor: 1,
    floorsCleared: 0,
    status: 'running',
    cause: 'none',
  };
}

/**
 * Advance the run to the next floor: a fresh level derived from the run seed
 * and the new floor number, a fresh physics/loot/enemy state, and the player
 * back at the new spawn point. Health, score, and Inertia carry over — the
 * run is one continuous descent. Returns false when the run is not running.
 */
export function advanceFloor(run: RunState): boolean {
  if (run.status !== 'running') return false;
  const nextFloor = run.floor + 1;
  const floorSeed = deriveFloorSeed(run.seed, nextFloor);
  const level = generateLevel(floorSeed);
  run.floor = nextFloor;
  run.floorsCleared += 1;
  run.level = level;
  run.physics = createPhysicsState(level);
  run.loot = createLootState(level, createRng(floorSeed ^ 0x10019));
  run.enemies = createEnemyState(level, createRng(floorSeed ^ 0x5eed5));
  run.moveDir = 0;
  return true;
}

/**
 * Check the exit portal for one tick. The portal is a point in tile
 * coordinates; the player clears the floor by coming within EXIT_RADIUS of
 * it. Clearing the last floor ends the run as a win ('escaped'); clearing any
 * other floor advances to the next one. Returns true when the portal was
 * touched this tick.
 */
export function checkExitPortal(run: RunState): boolean {
  if (run.status !== 'running') return false;
  const { player } = run.physics;
  const dx = player.x - (run.level.exit.x + 0.5);
  const dy = player.y - (run.level.exit.y + 0.5);
  if (dx * dx + dy * dy > EXIT_RADIUS * EXIT_RADIUS) return false;
  if (run.floor >= MAX_FLOORS) {
    run.floorsCleared += 1;
    run.status = 'won';
    run.cause = 'escaped';
    return true;
  }
  advanceFloor(run);
  return true;
}

/**
 * Check for death: the player at or below 0 hp ends the run as a loss.
 * Returns true when the run just ended.
 */
export function checkDeath(run: RunState): boolean {
  if (run.status !== 'running') return false;
  if (run.health.hp <= 0) {
    run.health.hp = 0;
    run.status = 'lost';
    run.cause = 'death';
    return true;
  }
  return false;
}

/** Build an immutable summary snapshot of the run's current state. */
export function summarizeRun(run: RunState): RunSummary {
  return {
    seed: run.seed,
    status: run.status,
    cause: run.cause,
    ticks: run.tick,
    floor: run.floor,
    floorsCleared: run.floorsCleared,
    score: run.score.score,
    multiplier: run.score.multiplier,
    flips: run.inertia.flips,
    lootCollected: run.loot.collected,
    enemiesAlive: run.enemies.enemies.length,
    hp: run.health.hp,
    maxHp: run.health.maxHp,
    damageTaken: run.health.damageTaken,
    hits: run.health.hits,
    slams: run.score.slams,
    debrisHits: run.score.debrisHits,
    levelHash: hashLevel(run.level),
  };
}

/**
 * Feed one input to the run. `heldMs` is the sustained hold duration for the
 * 'flip' action: any value > 0 accumulates Inertia charge, and 0 releases the
 * key (committing a flip only if the hold was long enough and charged).
 */
export function applyInput(run: RunState, action: InputAction, heldMs = 0): void {
  // A finished run ignores input: the simulation is frozen.
  if (run.status !== 'running') return;
  switch (action) {
    case 'flip':
      if (heldMs > 0) {
        holdFlip(run.inertia, heldMs);
      } else {
        if (releaseFlip(run.inertia)) {
          commitFlip(run.physics, run.tick);
          // A committed flip chains the combo and scores — but only while the
          // flux it just injected is above the threshold.
          scoreFlip(run.physics, run.score, run.tick);
        }
      }
      break;
    case 'moveLeft':
      run.moveDir = -1;
      break;
    case 'moveRight':
      run.moveDir = 1;
      break;
    case 'moveStop':
      run.moveDir = 0;
      break;
  }
}

/**
 * Advance the run by one fixed timestep. Deterministic: the same sequence of
 * createRun/applyInput/step calls always produces the same state. Movement
 * refills Inertia charge proportional to tiles traveled.
 */
export function stepRun(run: RunState): void {
  // A finished run is frozen: stepping it further is a no-op.
  if (run.status !== 'running') return;
  const { physics, inertia, level } = run;
  physics.player.vx = run.moveDir * MOVE_SPEED;
  const oldX = physics.player.x;
  stepPhysics(level, physics);
  stepLoot(level, physics, run.loot);
  stepEnemies(level, physics, run.enemies);
  // Enemy contact damage: enemies within CONTACT_RADIUS deal CONTACT_DAMAGE
  // (subject to invulnerability frames); taking a hit refills Inertia charge
  // so surviving a hit is a resource decision, not pure punishment.
  // The invulnerability counter is decremented AFTER contact resolution:
  // resolveEnemyContact sets invulnTicks = HIT_INVULN_TICKS on the hit tick,
  // so the window protects the hit tick plus the next HIT_INVULN_TICKS ticks.
  const dealt = resolveEnemyContact(physics, run.enemies, run.health);
  if (dealt > 0) {
    addHitCharge(inertia);
  }
  if (run.health.invulnTicks > 0) {
    run.health.invulnTicks -= 1;
  }

  // Flux-coupled combat (step 10): a fast landing slams nearby enemies and
  // lofts nearby loot; a flip while airborne drops debris on the player's
  // head. Both scale from the Gravity Flux magnitude and are zero below the
  // threshold. Debris damage lands on the player's health (subject to the
  // same invulnerability frames as enemy contact).
  const slamDealt = resolveLoftSlam(
    level,
    physics,
    run.enemies,
    run.loot,
    run.score,
    run.tick,
  );
  if (slamDealt > 0) {
    reapDeadEnemies(run.enemies);
  }
  const debrisDmg = resolveDebrisImpact(physics, run.score, run.tick);
  if (debrisDmg > 0 && run.health.invulnTicks === 0) {
    const applied = Math.min(debrisDmg, run.health.hp);
    run.health.hp -= applied;
    run.health.damageTaken += applied;
    run.health.hits += 1;
    run.health.invulnTicks = HIT_INVULN_TICKS;
  }
  // Combo bookkeeping: the multiplier decays once the flux window closes.
  stepCombat(run.score, run.tick);

  const moved = Math.abs(physics.player.x - oldX);
  if (moved > 0) {
    addMoveCharge(inertia, moved);
  }
  // Loot is collectible only from its resting side; picking one up refills
  // Inertia charge (loot is literally above you — flipping pays) and scores
  // base * multiplier while the flux is active.
  if (tryCollectLoot(physics, run.loot)) {
    addLootCharge(inertia);
    scoreLootCatch(physics, run.score, run.tick);
  }

  // Run loop (step 11): death ends the run; touching the exit portal either
  // clears the floor (advancing to the next one) or, on the last floor, wins
  // the run. The tick counter advances either way.
  if (checkDeath(run)) {
    run.tick += 1;
    return;
  }
  checkExitPortal(run);
  run.tick += 1;
}

/** Refill charge after the player takes a hit (step 7 wires damage in). */
export function onPlayerHit(run: RunState): void {
  addHitCharge(run.inertia);
}

/** Refill charge after the player loots an item (step 5 wires loot in). */
export function onLootPicked(run: RunState): void {
  addLootCharge(run.inertia);
}

/** Stable string hash of a run's level, for determinism checks. */
export function runLevelHash(run: RunState): string {
  return hashLevel(run.level);
}

// Autopilot bot (step 15): re-exported from the public core API. The bot only
// drives runs through createRun/applyInput/stepRun and reads state from the
// run object — no internal shortcuts.
export {
  createBotState,
  botStep,
  runBot,
  type BotState,
  type BotAction,
} from './bot';

// Plugin API (step 18): the stable, typed boundary between the core simulation
// and any host. A host creates a session with createSession(seed), drives it
// through input/step, reads state with getState/getSummary, and subscribes to
// events with on(type, listener). The session can be serialized to JSON and
// restored with restoreSession(json).
export {
  PLUGIN_API_VERSION,
  createSession,
  restoreSession,
  type PluginSession,
} from './plugin';
export {
  createEmitter,
  type CoreEvent,
  type CoreEventType,
  type CoreListener,
  type Unsubscribe,
  type CoreEmitter,
  type FlipEvent,
  type LootLandedEvent,
  type EnemyFlippedEvent,
  type DamageEvent,
  type RunEndEvent,
} from './events';
export {
  getState,
  loadState,
  serializeRun,
  deserializeRun,
  SnapshotValidationError,
  type RunSnapshot,
  type LevelSnapshot,
  type PhysicsSnapshot,
} from './serialize';
export { validateRunSnapshot, parseRunSnapshot } from './validate';