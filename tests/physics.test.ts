import { describe, expect, it } from 'vitest';
import {
  createRun,
  stepRun,
  commitFlip,
  activeZoneFlux,
  sampleFlux,
  FLUX_THRESHOLD,
  FLUX_DECAY,
  FIXED_DT,
  type RunState,
} from '../src/core/index';

/** Run a committed flip at the current tick and return the flux spike. */
function flipAndMeasure(run: RunState): number {
  commitFlip(run.physics, run.tick);
  return activeZoneFlux(run.physics);
}

describe('gravity vector model', () => {
  it('starts with downward gravity (+1)', () => {
    const run = createRun(11);
    expect(run.physics.gravity).toBe(1);
  });

  it('commitFlip reverses the gravity sign', () => {
    const run = createRun(11);
    commitFlip(run.physics, run.tick);
    expect(run.physics.gravity).toBe(-1);
    commitFlip(run.physics, run.tick);
    expect(run.physics.gravity).toBe(1);
  });

  it('records the tick of the last committed flip', () => {
    const run = createRun(11);
    expect(run.physics.lastFlipTick).toBe(-1);
    stepRun(run);
    stepRun(run);
    commitFlip(run.physics, run.tick);
    expect(run.physics.lastFlipTick).toBe(run.tick);
  });
});

describe('gravity flux field', () => {
  it('spikes |flux| in the player active zone above threshold immediately after a committed flip', () => {
    // The headline assertion: across several seeds, a committed flip must
    // push |flux| inside the player's active zone well past the threshold.
    for (const seed of [1, 2, 3, 7, 42]) {
      const run = createRun(seed);
      const before = activeZoneFlux(run.physics);
      expect(before).toBe(0);

      const spike = flipAndMeasure(run);
      expect(spike).toBeGreaterThan(FLUX_THRESHOLD);
      // The player's own cell carries the strongest flux.
      const center = Math.abs(
        sampleFlux(run.physics, Math.floor(run.physics.player.x), Math.floor(run.physics.player.y)),
      );
      expect(center).toBeGreaterThanOrEqual(spike - 1e-6);
    }
  });

  it('decays the flux field toward zero over ticks', () => {
    const run = createRun(5);
    flipAndMeasure(run);
    const peak = activeZoneFlux(run.physics);

    let prev = peak;
    for (let i = 0; i < 10; i += 1) {
      stepRun(run);
      const now = activeZoneFlux(run.physics);
      expect(now).toBeLessThanOrEqual(prev);
      prev = now;
    }
    expect(prev).toBeLessThan(peak);

    // After enough ticks the field fully settles.
    for (let i = 0; i < 400; i += 1) {
      stepRun(run);
    }
    expect(activeZoneFlux(run.physics)).toBe(0);
  });

  it('applies the documented per-tick decay factor', () => {
    const run = createRun(9);
    flipAndMeasure(run);
    const peak = activeZoneFlux(run.physics);
    stepRun(run);
    const after = activeZoneFlux(run.physics);
    // Float32 storage means ~1e-5 relative precision; compare loosely.
    expect(after).toBeCloseTo(peak * FLUX_DECAY, 3);
  });

  it('flux is zero far from the player after a flip', () => {
    const run = createRun(3);
    flipAndMeasure(run);
    // A corner of the map is far outside the active zone.
    expect(sampleFlux(run.physics, 0, 0)).toBe(0);
    expect(sampleFlux(run.physics, run.level.width - 1, run.level.height - 1)).toBe(0);
  });
});

describe('fixed-dt physics step', () => {
  it('is deterministic: identical seeds produce identical states', () => {
    const a = createRun(77);
    const b = createRun(77);
    for (const run of [a, b]) {
      for (let i = 0; i < 120; i += 1) {
        if (i === 30) commitFlip(run.physics, run.tick);
        if (i === 75) commitFlip(run.physics, run.tick);
        stepRun(run);
      }
    }
    expect(a.physics.player).toEqual(b.physics.player);
    expect(a.physics.gravity).toBe(b.physics.gravity);
    expect(Array.from(a.physics.flux.values)).toEqual(Array.from(b.physics.flux.values));
    expect(a.tick).toBe(b.tick);
  });

  it('keeps the player inside the level and never inside a solid tile', () => {
    const run = createRun(21);
    for (let i = 0; i < 600; i += 1) {
      if (i % 97 === 0) commitFlip(run.physics, run.tick);
      stepRun(run);
      const { player } = run.physics;
      expect(player.x).toBeGreaterThanOrEqual(0);
      expect(player.x).toBeLessThan(run.level.width);
      expect(player.y).toBeGreaterThanOrEqual(0);
      expect(player.y).toBeLessThan(run.level.height);
      const tx = Math.floor(player.x);
      const ty = Math.floor(player.y);
      const t = run.level.grid[ty * run.level.width + tx];
      // The tile the player occupies must never be solid.
      expect(t).toBe(0);
    }
  });

  it('the player rests on the floor under normal gravity', () => {
    const run = createRun(4);
    for (let i = 0; i < 240; i += 1) {
      stepRun(run);
    }
    expect(run.physics.player.grounded).toBe(true);
    expect(run.physics.player.vy).toBe(0);
  });

  it('after a flip the player leaves the ground and falls upward', () => {
    const run = createRun(4);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const yBefore = run.physics.player.y;
    commitFlip(run.physics, run.tick);
    expect(run.physics.player.grounded).toBe(false);
    for (let i = 0; i < 30; i += 1) stepRun(run);
    // Gravity is now -1: the player has moved up (smaller y).
    expect(run.physics.player.y).toBeLessThan(yBefore);
  });

  it('advances exactly one fixed timestep per stepRun', () => {
    const run = createRun(8);
    const t0 = run.tick;
    stepRun(run);
    expect(run.tick).toBe(t0 + 1);
    expect(FIXED_DT).toBeGreaterThan(0);
  });
});