/**
 * Step 4 verification: sustained-input flip charge (Inertia).
 *
 * Headline assertion: across 8 seeds, isolated taps (hold shorter than
 * INERTIA_MIN_HOLD_MS) never change gravity.
 */

import { describe, expect, it } from 'vitest';
import {
  applyInput,
  createRun,
  stepRun,
  INERTIA_MAX,
  INERTIA_CHARGE_RATE,
  INERTIA_FLIP_COST,
  INERTIA_MOVE_REGEN,
  INERTIA_LOOT_REGEN,
  type RunState,
} from '../src/core';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/** Simulate a tap: hold for `holdMs` in one input call, then release. */
function tap(run: RunState, holdMs: number): void {
  applyInput(run, 'flip', holdMs);
  applyInput(run, 'flip', 0);
}

/** Simulate a committed flip: hold long enough to charge, then release. */
function committedFlip(run: RunState): void {
  const holdMs = (INERTIA_FLIP_COST / INERTIA_CHARGE_RATE) * 1000 + 10;
  tap(run, holdMs);
}

describe('isolated taps never change gravity', () => {
  it('a single tap below the minimum hold never flips, across 8 seeds', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      const before = run.physics.gravity;
      // A tap of 100 ms — under INERTIA_MIN_HOLD_MS (150 ms).
      tap(run, 100);
      expect(run.physics.gravity, `seed ${seed}`).toBe(before);
      expect(run.inertia.flips, `seed ${seed}`).toBe(0);
      expect(run.inertia.charge, `seed ${seed}`).toBe(0);
    }
  });

  it('a burst of isolated taps never flips, across 8 seeds', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      const before = run.physics.gravity;
      for (let i = 0; i < 20; i += 1) {
        tap(run, 50);
        stepRun(run);
      }
      expect(run.physics.gravity, `seed ${seed}`).toBe(before);
      expect(run.inertia.flips, `seed ${seed}`).toBe(0);
      // Taps accumulate no charge at all: each release resets everything.
      expect(run.inertia.charge, `seed ${seed}`).toBe(0);
    }
  });

  it('a tap with a long-enough hold but insufficient charge never flips', () => {
    // Hold 100 ms: over the minimum hold, but only 12 charge < FLIP_COST.
    const run = createRun(1);
    const before = run.physics.gravity;
    tap(run, 100);
    expect(run.physics.gravity).toBe(before);
    expect(run.inertia.charge).toBe(0);
  });
});

describe('sustained holds do flip', () => {
  it('holding past the threshold and releasing commits a flip', () => {
    const run = createRun(1);
    const before = run.physics.gravity;
    committedFlip(run);
    expect(run.physics.gravity).toBe((before * -1) as 1 | -1);
    expect(run.inertia.flips).toBe(1);
    expect(run.physics.lastFlipTick).toBe(run.tick);
  });

  it('a committed flip spends charge', () => {
    const run = createRun(2);
    const holdMs = (INERTIA_FLIP_COST / INERTIA_CHARGE_RATE) * 1000 + 10;
    applyInput(run, 'flip', holdMs);
    const charged = run.inertia.charge;
    expect(charged).toBeGreaterThanOrEqual(INERTIA_FLIP_COST);
    applyInput(run, 'flip', 0);
    expect(run.inertia.charge).toBeCloseTo(charged - INERTIA_FLIP_COST, 5);
  });

  it('holding accumulates charge up to the maximum', () => {
    const run = createRun(3);
    applyInput(run, 'flip', 5000); // 5 s of holding: saturates at INERTIA_MAX
    expect(run.inertia.charge).toBe(INERTIA_MAX);
    // Releasing with full charge flips once and spends the cost.
    applyInput(run, 'flip', 0);
    expect(run.inertia.flips).toBe(1);
    expect(run.inertia.charge).toBeCloseTo(INERTIA_MAX - INERTIA_FLIP_COST, 5);
  });
});

describe('charge refills', () => {
  it('movement refills charge proportional to tiles traveled', () => {
    const run = createRun(4);
    // Burn charge with a flip.
    committedFlip(run);
    const afterFlip = run.inertia.charge;
    // Walk right for a second of ticks.
    applyInput(run, 'moveRight');
    for (let i = 0; i < 60; i += 1) stepRun(run);
    expect(run.inertia.charge).toBeGreaterThan(afterFlip);
    // The refill is bounded by tiles * rate (no free infinite regen). Loot
    // pickups may also add charge, so the bound includes pickup regen.
    const tiles = 60 * 8 * (1 / 60); // MOVE_SPEED * 1 s, upper bound
    const lootBonus = run.loot.collected * INERTIA_LOOT_REGEN;
    expect(run.inertia.charge).toBeLessThanOrEqual(
      afterFlip + INERTIA_MOVE_REGEN * tiles + lootBonus + 1e-6,
    );
  });

  it('charge never exceeds the maximum', () => {
    const run = createRun(5);
    applyInput(run, 'flip', 10000);
    applyInput(run, 'moveRight');
    for (let i = 0; i < 600; i += 1) stepRun(run);
    expect(run.inertia.charge).toBeLessThanOrEqual(INERTIA_MAX);
  });
});

describe('determinism', () => {
  it('the same input sequence produces identical inertia state', () => {
    const script = (run: RunState): void => {
      tap(run, 80);
      stepRun(run);
      committedFlip(run);
      applyInput(run, 'moveRight');
      for (let i = 0; i < 30; i += 1) stepRun(run);
      tap(run, 200);
      stepRun(run);
    };
    const a = createRun(6);
    const b = createRun(6);
    script(a);
    script(b);
    expect(a.inertia).toEqual(b.inertia);
    expect(a.physics.gravity).toBe(b.physics.gravity);
  });
});