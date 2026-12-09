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
  type PhysicsState,
} from './physics';

export const CORE_VERSION = '0.1.0';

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

/** Minimal run state; expanded by later steps (loot, enemies, scoring). */
export interface RunState {
  seed: number;
  tick: number;
  level: Level;
  physics: PhysicsState;
}

/** Create a fresh run for a deterministic seed. */
export function createRun(seed: number): RunState {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  const level = generateLevel(seed);
  return { seed, tick: 0, level, physics: createPhysicsState(level) };
}

/**
 * Advance the run by one fixed timestep. Deterministic: the same sequence of
 * createRun/step calls always produces the same state.
 */
export function stepRun(run: RunState): void {
  stepPhysics(run.level, run.physics);
  run.tick += 1;
}

/** Stable string hash of a run's level, for determinism checks. */
export function runLevelHash(run: RunState): string {
  return hashLevel(run.level);
}