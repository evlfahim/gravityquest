/**
 * GravityQuest core simulation.
 *
 * Zero DOM, canvas, or window references. This module must stay runnable
 * identically in Node (tests, CLI, bot) and in the browser shell.
 */

import { generateLevel, hashLevel, type Level } from './level';

export const CORE_VERSION = '0.1.0';

export { createRng } from './rng';
export type { Rng } from './rng';
export { generateLevel, hashLevel, Tile } from './level';
export type { Level, Room, Ledge, CeilingAnchor, ExitPortal } from './level';

/** Minimal run state; expanded by later steps (physics, loot, enemies). */
export interface RunState {
  seed: number;
  tick: number;
  level: Level;
}

/** Create a fresh run for a deterministic seed. */
export function createRun(seed: number): RunState {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  return { seed, tick: 0, level: generateLevel(seed) };
}

/** Stable string hash of a run's level, for determinism checks. */
export function runLevelHash(run: RunState): string {
  return hashLevel(run.level);
}