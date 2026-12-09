/**
 * GravityQuest core simulation.
 *
 * Zero DOM, canvas, or window references. This module must stay runnable
 * identically in Node (tests, CLI, bot) and in the browser shell.
 */

export const CORE_VERSION = '0.1.0';

/** Minimal run state; expanded by later steps (physics, loot, enemies). */
export interface RunState {
  seed: number;
  tick: number;
}

/** Create a fresh run for a deterministic seed. */
export function createRun(seed: number): RunState {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  return { seed, tick: 0 };
}