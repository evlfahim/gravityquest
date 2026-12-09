/**
 * Step 6 verification: surface-bound enemies.
 *
 * Headline assertion: after each committed flip, every enemy's grounded side
 * equals the INVERSE of the run's gravity sign — enemies stand on the ceiling
 * under gravity +1 and fall downward to walk the floor under gravity -1.
 * Also verifies patrol/chase states and determinism.
 */

import { describe, expect, it } from 'vitest';
import {
  applyInput,
  createRun,
  stepRun,
  CHASE_RADIUS,
  INERTIA_CHARGE_RATE,
  INERTIA_FLIP_COST,
  type RunState,
} from '../src/core';

const SEEDS = [1, 2, 3, 4, 5];

/** Simulate a committed flip: hold long enough to charge, then release. */
function committedFlip(run: RunState): void {
  const holdMs = (INERTIA_FLIP_COST / INERTIA_CHARGE_RATE) * 1000 + 10;
  applyInput(run, 'flip', holdMs);
  applyInput(run, 'flip', 0);
}

describe('enemies spawn deterministically', () => {
  it('the same seed produces identical enemies', () => {
    const a = createRun(11);
    const b = createRun(11);
    expect(a.enemies.enemies).toEqual(b.enemies.enemies);
    expect(a.enemies.enemies.length).toBe(a.level.ceilingAnchors.length);
  });
});

describe('grounded side is the inverse of the gravity sign', () => {
  it('enemies stand on the ceiling under gravity +1', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      expect(run.physics.gravity, `seed ${seed}`).toBe(1);
      for (let i = 0; i < 240; i += 1) stepRun(run);
      for (const enemy of run.enemies.enemies) {
        expect(enemy.grounded, `seed ${seed} enemy ${enemy.id}`).toBe(true);
        // Headline: grounded side equals the inverse of the gravity sign.
        expect(enemy.groundedSide, `seed ${seed} enemy ${enemy.id}`).toBe(
          (run.physics.gravity * -1) as 1 | -1,
        );
      }
    }
  });

  it('after a committed flip enemies fall downward and stand on the floor', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      for (let i = 0; i < 240; i += 1) stepRun(run);
      committedFlip(run);
      expect(run.physics.gravity, `seed ${seed}`).toBe(-1);
      // Run long enough for enemies to fall to the floor and settle.
      for (let i = 0; i < 600; i += 1) stepRun(run);
      for (const enemy of run.enemies.enemies) {
        expect(enemy.grounded, `seed ${seed} enemy ${enemy.id}`).toBe(true);
        // Headline: grounded side flipped to the inverse of the new gravity.
        // Gravity is -1, so enemies stand on the floor -> groundedSide +1.
        expect(enemy.groundedSide, `seed ${seed} enemy ${enemy.id}`).toBe(1);
      }
    }
  });

  it('flipping back up returns enemies to the ceiling', () => {
    const run = createRun(3);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    committedFlip(run);
    for (let i = 0; i < 600; i += 1) stepRun(run);
    // Gravity -1 -> enemies stand on the floor -> groundedSide +1.
    expect(run.enemies.enemies.every((e) => e.groundedSide === 1)).toBe(true);
    committedFlip(run);
    for (let i = 0; i < 600; i += 1) stepRun(run);
    expect(run.physics.gravity).toBe(1);
    // Gravity +1 -> enemies stand on the ceiling -> groundedSide -1.
    expect(run.enemies.enemies.every((e) => e.groundedSide === -1)).toBe(true);
  });

  it('grounded side equals the inverse of gravity after every flip in a flip sequence', () => {
    const run = createRun(4);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    for (let flip = 0; flip < 4; flip += 1) {
      committedFlip(run);
      for (let i = 0; i < 600; i += 1) stepRun(run);
      const inverse = (run.physics.gravity * -1) as 1 | -1;
      for (const enemy of run.enemies.enemies) {
        expect(enemy.grounded, `flip ${flip} enemy ${enemy.id}`).toBe(true);
        expect(enemy.groundedSide, `flip ${flip} enemy ${enemy.id}`).toBe(inverse);
      }
    }
  });
});

describe('patrol and chase states', () => {
  it('grounded enemies patrol when the player is far away', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    // Park the player far from every enemy.
    const enemy = run.enemies.enemies[0];
    run.physics.player.x = enemy.x > run.level.width / 2 ? 2.5 : run.level.width - 2.5;
    for (let i = 0; i < 60; i += 1) stepRun(run);
    const far = run.enemies.enemies.filter((e) => {
      const dx = e.x - run.physics.player.x;
      const dy = e.y - run.physics.player.y;
      return dx * dx + dy * dy > CHASE_RADIUS * CHASE_RADIUS;
    });
    expect(far.length).toBeGreaterThan(0);
    expect(far.every((e) => e.mode === 'patrol')).toBe(true);
  });

  it('a grounded enemy in range switches to chase and moves toward the player', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    expect(enemy.grounded).toBe(true);
    // Put the player on the same surface, a few tiles away.
    run.physics.player.x = enemy.x + 3;
    run.physics.player.y = enemy.y;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    for (let i = 0; i < 30; i += 1) stepRun(run);
    expect(enemy.mode).toBe('chase');
    // The enemy closed the distance toward the player.
    expect(Math.abs(enemy.x - run.physics.player.x)).toBeLessThan(3);
  });
});

describe('determinism', () => {
  it('the same script produces identical enemy state', () => {
    const script = (run: RunState): void => {
      for (let i = 0; i < 120; i += 1) stepRun(run);
      committedFlip(run);
      for (let i = 0; i < 200; i += 1) stepRun(run);
    };
    const a = createRun(9);
    const b = createRun(9);
    script(a);
    script(b);
    expect(a.enemies.enemies).toEqual(b.enemies.enemies);
  });
});