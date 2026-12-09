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
  type EnemyState,
  type PlayerHealth,
} from './enemies';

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
} from './enemies';
export type { EnemyState, Enemy, EnemyMode, PlayerHealth } from './enemies';

/** Input actions the shell (or bot) can send to the core. */
export type InputAction =
  | 'flip' // sustained hold: heldMs > 0 accumulates charge, 0 releases
  | 'moveLeft'
  | 'moveRight'
  | 'moveStop';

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
  };
}

/**
 * Feed one input to the run. `heldMs` is the sustained hold duration for the
 * 'flip' action: any value > 0 accumulates Inertia charge, and 0 releases the
 * key (committing a flip only if the hold was long enough and charged).
 */
export function applyInput(run: RunState, action: InputAction, heldMs = 0): void {
  switch (action) {
    case 'flip':
      if (heldMs > 0) {
        holdFlip(run.inertia, heldMs);
      } else {
        if (releaseFlip(run.inertia)) {
          commitFlip(run.physics, run.tick);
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
  const moved = Math.abs(physics.player.x - oldX);
  if (moved > 0) {
    addMoveCharge(inertia, moved);
  }
  // Loot is collectible only from its resting side; picking one up refills
  // Inertia charge (loot is literally above you — flipping pays).
  if (tryCollectLoot(physics, run.loot)) {
    addLootCharge(inertia);
  }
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