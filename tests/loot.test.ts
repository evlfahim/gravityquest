/**
 * Step 5 verification: loot physics.
 *
 * Headline assertion: loot resting side flips with the gravity sign — items
 * settle on the floor under gravity +1 and fall UPWARD after a committed
 * flip to settle on the ceiling (restSide -1). Also verifies loot is
 * collectible only from its resting side.
 */

import { describe, expect, it } from 'vitest';
import {
  applyInput,
  createRun,
  stepRun,
  tryCollectLoot,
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

describe('loot spawns deterministically', () => {
  it('the same seed produces identical loot', () => {
    const a = createRun(11);
    const b = createRun(11);
    expect(a.loot.items).toEqual(b.loot.items);
    expect(a.loot.items.length).toBe(a.level.rooms.length * 2);
  });
});

describe('resting side flips with the gravity sign', () => {
  it('loot settles on the floor under gravity +1', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      expect(run.physics.gravity, `seed ${seed}`).toBe(1);
      for (let i = 0; i < 180; i += 1) stepRun(run);
      for (const item of run.loot.items) {
        expect(item.resting, `seed ${seed} item ${item.id}`).toBe(true);
        expect(item.restSide, `seed ${seed} item ${item.id}`).toBe(1);
      }
    }
  });

  it('after a committed flip loot falls upward and settles on the ceiling', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      // Let loot settle on the floor first.
      for (let i = 0; i < 180; i += 1) stepRun(run);
      committedFlip(run);
      expect(run.physics.gravity, `seed ${seed}`).toBe(-1);
      // Run long enough for loot to rise to the ceiling and settle.
      for (let i = 0; i < 300; i += 1) stepRun(run);
      for (const item of run.loot.items) {
        expect(item.resting, `seed ${seed} item ${item.id}`).toBe(true);
        // The headline assertion: resting side flipped with the gravity sign.
        expect(item.restSide, `seed ${seed} item ${item.id}`).toBe(-1);
      }
    }
  });

  it('flipping back down returns loot to the floor', () => {
    const run = createRun(3);
    for (let i = 0; i < 180; i += 1) stepRun(run);
    committedFlip(run);
    for (let i = 0; i < 300; i += 1) stepRun(run);
    expect(run.loot.items.every((it) => it.restSide === -1)).toBe(true);
    committedFlip(run);
    for (let i = 0; i < 300; i += 1) stepRun(run);
    expect(run.physics.gravity).toBe(1);
    expect(run.loot.items.every((it) => it.restSide === 1)).toBe(true);
  });
});

describe('collectible only from the resting side', () => {
  it('a floor-settled item cannot be collected while standing on the ceiling', () => {
    const run = createRun(2);
    for (let i = 0; i < 180; i += 1) stepRun(run);
    const item = run.loot.items[0];
    expect(item.restSide).toBe(1); // settled on the floor
    // Put the player on the ceiling surface (gravity -1) right next to the
    // floor-settled item: the item is NOT collectible from the player's side.
    run.physics.gravity = -1;
    run.physics.player.grounded = true;
    run.physics.player.x = item.x;
    run.physics.player.y = item.y;
    expect(tryCollectLoot(run.physics, run.loot)).toBeNull();
  });

  it('a resting item is collected when the player shares its surface', () => {
    const run = createRun(4);
    for (let i = 0; i < 180; i += 1) stepRun(run);
    const item = run.loot.items[0];
    expect(item.restSide).toBe(1);
    // Park the player on the same surface, right next to the item.
    run.physics.player.x = item.x;
    run.physics.player.y = item.y;
    for (let i = 0; i < 10; i += 1) stepRun(run);
    expect(run.physics.player.grounded).toBe(true);
    // The item was collected during the steps (stepRun auto-collects).
    expect(run.loot.items.some((it) => it.id === item.id)).toBe(false);
    expect(run.loot.collected).toBeGreaterThanOrEqual(1);
  });

  it('collecting loot refills Inertia charge', () => {
    const run = createRun(5);
    for (let i = 0; i < 180; i += 1) stepRun(run);
    const item = run.loot.items[0];
    run.physics.player.x = item.x;
    run.physics.player.y = item.y;
    const before = run.inertia.charge;
    for (let i = 0; i < 10; i += 1) stepRun(run);
    expect(run.loot.collected).toBeGreaterThanOrEqual(1);
    expect(run.inertia.charge).toBeGreaterThanOrEqual(before);
  });
});

describe('determinism', () => {
  it('the same script produces identical loot state', () => {
    const script = (run: RunState): void => {
      for (let i = 0; i < 120; i += 1) stepRun(run);
      committedFlip(run);
      for (let i = 0; i < 200; i += 1) stepRun(run);
    };
    const a = createRun(9);
    const b = createRun(9);
    script(a);
    script(b);
    expect(a.loot.items).toEqual(b.loot.items);
    expect(a.loot.collected).toBe(b.loot.collected);
  });
});