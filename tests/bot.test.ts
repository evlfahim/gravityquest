/**
 * Bot tests: verify the autopilot bot reaches the exit on at least 3 of 5 seeds.
 */

import { describe, it, expect } from 'vitest';
import { runBot } from '../src/core/bot';
import { createRun, stepRun, applyInput, type RunState } from '../src/core/index';

const SEEDS = [1, 2, 3, 4, 5];
const TICK_BUDGET = 3000;

describe('autopilot bot', () => {
  it('reaches the exit on at least 3 of 5 seeds', () => {
    let reached = 0;
    for (const seed of SEEDS) {
      const run = runBot(seed, TICK_BUDGET);
      // The bot "reaches the exit" if it cleared at least one floor
      // (floorsCleared > 0) or won the run.
      if (run.floorsCleared > 0 || run.status === 'won') {
        reached += 1;
      }
      console.log(
        `seed=${seed} status=${run.status} cause=${run.cause} ` +
        `floorsCleared=${run.floorsCleared} floor=${run.floor} ` +
        `ticks=${run.tick} hp=${run.health.hp} flips=${run.inertia.flips}`,
      );
    }
    expect(reached).toBeGreaterThanOrEqual(3);
  });

  it('is deterministic: same seed produces same outcome', () => {
    const seed = 1;
    const run1 = runBot(seed, TICK_BUDGET);
    const run2 = runBot(seed, TICK_BUDGET);
    expect(run1.status).toBe(run2.status);
    expect(run1.floorsCleared).toBe(run2.floorsCleared);
    expect(run1.tick).toBe(run2.tick);
    expect(run1.inertia.flips).toBe(run2.inertia.flips);
  });

  it('does not crash on any seed', () => {
    for (const seed of SEEDS) {
      expect(() => runBot(seed, TICK_BUDGET)).not.toThrow();
    }
  });
});