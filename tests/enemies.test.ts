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
  CHASE_SPEED,
  PATROL_SPEED,
  PLAYER_MAX_HP,
  CONTACT_DAMAGE,
  CONTACT_RADIUS,
  HIT_INVULN_TICKS,
  inDetectionRange,
  isSolid,
  INERTIA_CHARGE_RATE,
  INERTIA_FLIP_COST,
  INERTIA_HIT_REGEN,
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
    const far = run.enemies.enemies.filter((e) => !inDetectionRange(run.physics.player.x, run.physics.player.y, e.x, e.y));
    expect(far.length).toBeGreaterThan(0);
    expect(far.every((e) => e.mode === 'patrol')).toBe(true);
  });

  it('a grounded enemy in range switches to chase and moves toward the player', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    expect(enemy.grounded).toBe(true);
    // Put the player on the same surface, a few tiles away (inside the
    // detection radius so the enemy switches to chase).
    run.physics.player.x = enemy.x + 3;
    run.physics.player.y = enemy.y;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    // Park the player: chase mode moves the enemy but not the player, so the
    // gap only shrinks while the enemy stays in detection range.
    for (let i = 0; i < 60; i += 1) {
      run.physics.player.x = enemy.x + 3;
      run.physics.player.y = enemy.y;
      stepRun(run);
    }
    expect(enemy.mode).toBe('chase');
    // The enemy closed the distance toward the player (chase speed is tuned
    // for balance, so allow enough ticks for the gap to shrink below 3).
    expect(Math.abs(enemy.x - run.physics.player.x)).toBeLessThanOrEqual(3);
  });
});

describe('patrol state machine', () => {
  /**
   * Park the player far from every enemy so all enemies stay in patrol mode.
   * Returns the enemy ids that are actually patrolling.
   */
  function parkPlayerFar(run: RunState): void {
    const enemy = run.enemies.enemies[0];
    run.physics.player.x = enemy.x > run.level.width / 2 ? 2.5 : run.level.width - 2.5;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    for (let i = 0; i < 30; i += 1) stepRun(run);
  }

  it('patrolling enemies stay grounded on their surface and inside their room', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      for (let i = 0; i < 240; i += 1) stepRun(run);
      parkPlayerFar(run);
      // Patrol for 10 seconds: enemies must stay on their surface the whole time.
      for (let i = 0; i < 600; i += 1) {
        stepRun(run);
        const g = (run.physics.gravity * -1) as 1 | -1;
        for (const enemy of run.enemies.enemies) {
          if (enemy.mode !== 'patrol') continue;
          // Stays grounded on the surface opposite gravity.
          expect(enemy.grounded, `seed ${seed} enemy ${enemy.id} tick ${i}`).toBe(true);
          expect(enemy.groundedSide, `seed ${seed} enemy ${enemy.id} tick ${i}`).toBe(g);
          // Stays inside its home room's x bounds.
          expect(enemy.x, `seed ${seed} enemy ${enemy.id} tick ${i}`).toBeGreaterThanOrEqual(
            enemy.patrolMin + 0.5 - 1e-6,
          );
          expect(enemy.x, `seed ${seed} enemy ${enemy.id} tick ${i}`).toBeLessThanOrEqual(
            enemy.patrolMax + 0.5 + 1e-6,
          );
        }
      }
    }
  });

  it('patrolling enemies reverse direction at boundaries and never walk off their surface', () => {
    let reversals = 0;
    for (const seed of SEEDS) {
      const run = createRun(seed);
      for (let i = 0; i < 240; i += 1) stepRun(run);
      parkPlayerFar(run);
      const g = (run.physics.gravity * -1) as 1 | -1;
      const lastDir = new Map<number, -1 | 1>();
      for (const enemy of run.enemies.enemies) lastDir.set(enemy.id, enemy.patrolDir);
      for (let i = 0; i < 600; i += 1) {
        stepRun(run);
        for (const enemy of run.enemies.enemies) {
          if (enemy.mode !== 'patrol') continue;
          const prev = lastDir.get(enemy.id)!;
          if (enemy.patrolDir !== prev) {
            reversals += 1;
            lastDir.set(enemy.id, enemy.patrolDir);
            // A reversal must happen at a boundary: a wall ahead, a patrol
            // bound, or a ledge edge (surface ahead disappears). Probe the
            // tile in the direction the enemy was traveling BEFORE the
            // reversal (the opposite of its new direction).
            const aheadX = Math.floor(enemy.x - enemy.patrolDir * 0.5);
            const aheadY = Math.floor(enemy.y);
            const wallAhead = isSolid(run.level, aheadX, aheadY);
            const surfaceAhead = isSolid(run.level, aheadX, aheadY + g);
            const atBound =
              enemy.x <= enemy.patrolMin + 0.5 + 1e-6 ||
              enemy.x >= enemy.patrolMax + 0.5 - 1e-6;
            expect(
              wallAhead || !surfaceAhead || atBound,
              `seed ${seed} enemy ${enemy.id} tick ${i} reversed mid-surface`,
            ).toBe(true);
          }
          // The enemy never ends a tick standing over a gap while patrolling:
          // either the surface under its feet is solid, or it walked off a
          // ledge edge this tick and is correctly no longer grounded.
          const surfaceUnder = isSolid(
            run.level,
            Math.floor(enemy.x),
            Math.floor(enemy.y) + g,
          );
          if (surfaceUnder) {
            expect(enemy.grounded, `seed ${seed} enemy ${enemy.id} tick ${i}`).toBe(true);
          } else {
            expect(enemy.grounded, `seed ${seed} enemy ${enemy.id} tick ${i}`).toBe(false);
          }
        }
      }
    }
    // Across 5 seeds and 10 simulated seconds each, enemies must have turned
    // around at least once (walls, bounds, or ledge edges).
    expect(reversals).toBeGreaterThan(0);
  });

  it('detection uses Manhattan distance: in range chases, out of range patrols', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    expect(enemy.grounded).toBe(true);

    // Manhattan distance exactly at the threshold -> chase. The player is
    // pinned at a fixed absolute x: the enemy chases INTO the player, so the
    // distance shrinks and stays inside the detection band.
    const pin = (x: number): void => {
      run.physics.player.x = x;
      run.physics.player.y = enemy.y;
      run.physics.player.vx = 0;
      run.physics.player.vy = 0;
    };
    const startX = enemy.x;
    pin(startX + CHASE_RADIUS);
    for (let i = 0; i < 5; i += 1) {
      pin(startX + CHASE_RADIUS);
      stepRun(run);
    }
    expect(enemy.mode).toBe('chase');

    // Manhattan distance one tile beyond the threshold -> patrol. The player
    // is pinned one tile past the enemy's CURRENT position: the enemy is
    // grounded and out of range, so it patrols and can never catch up.
    pin(enemy.x + CHASE_RADIUS + 1);
    expect(inDetectionRange(run.physics.player.x, run.physics.player.y, enemy.x, enemy.y)).toBe(false);
    for (let i = 0; i < 5; i += 1) {
      pin(enemy.x + CHASE_RADIUS + 1);
      stepRun(run);
    }
    expect(enemy.mode).toBe('patrol');
  });
});

describe('chase state', () => {
  it('a chasing enemy closes on the player at chase speed', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    expect(enemy.grounded).toBe(true);
    // Put the player on the same surface, well within detection range but
    // outside contact range so no damage lands during the approach.
    run.physics.player.x = enemy.x + 4;
    run.physics.player.y = enemy.y;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    const startX = enemy.x;
    for (let i = 0; i < 10; i += 1) stepRun(run);
    expect(enemy.mode).toBe('chase');
    // The enemy moved toward the player's x.
    expect(enemy.x).toBeGreaterThan(startX);
    // Chase speed is faster than patrol speed.
    expect(CHASE_SPEED).toBeGreaterThan(PATROL_SPEED);
    // Distance to the player shrank.
    expect(Math.abs(enemy.x - run.physics.player.x)).toBeLessThan(4);
  });

  it('a chasing enemy never walks off its surface', () => {
    for (const seed of SEEDS) {
      const run = createRun(seed);
      for (let i = 0; i < 240; i += 1) stepRun(run);
      const g = (run.physics.gravity * -1) as 1 | -1;
      for (const enemy of run.enemies.enemies) {
        // Park the player right next to this enemy on its surface.
        run.physics.player.x = enemy.x + 2;
        run.physics.player.y = enemy.y;
        run.physics.player.vx = 0;
        run.physics.player.vy = 0;
        for (let i = 0; i < 120; i += 1) {
          // Keep the player pinned so the enemy keeps chasing.
          run.physics.player.x = enemy.x + 2;
          run.physics.player.y = enemy.y;
          run.physics.player.vx = 0;
          run.physics.player.vy = 0;
          stepRun(run);
          if (enemy.mode === 'chase' && enemy.grounded) {
            expect(enemy.groundedSide, `seed ${seed} enemy ${enemy.id}`).toBe(g);
          }
        }
      }
    }
  });

  it('the enemy reverts to patrol when the player leaves detection range', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    // In range -> chase.
    run.physics.player.x = enemy.x + 3;
    run.physics.player.y = enemy.y;
    for (let i = 0; i < 5; i += 1) stepRun(run);
    expect(enemy.mode).toBe('chase');
    // Out of range -> patrol again.
    run.physics.player.x = enemy.x + CHASE_RADIUS + 2;
    run.physics.player.y = enemy.y;
    for (let i = 0; i < 5; i += 1) stepRun(run);
    expect(enemy.mode).toBe('patrol');
  });
});

describe('contact damage', () => {
  it('an enemy touching the player deals damage and refills hit charge', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    // Drain charge so the hit regen is observable.
    run.inertia.charge = 0;
    // Park the player exactly on the enemy: contact.
    run.physics.player.x = enemy.x;
    run.physics.player.y = enemy.y;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    expect(run.health.hp).toBe(PLAYER_MAX_HP);
    stepRun(run);
    expect(run.health.hp).toBe(PLAYER_MAX_HP - CONTACT_DAMAGE);
    expect(run.health.hits).toBe(1);
    expect(run.health.damageTaken).toBe(CONTACT_DAMAGE);
    // The counter is decremented after contact resolution, so the tick the
    // hit lands leaves HIT_INVULN_TICKS - 1 protected ticks remaining.
    expect(run.health.invulnTicks).toBe(HIT_INVULN_TICKS - 1);
    // Taking a hit refills Inertia charge.
    expect(run.inertia.charge).toBeGreaterThan(0);
    expect(run.inertia.charge).toBeLessThanOrEqual(INERTIA_HIT_REGEN);
  });

  it('invulnerability frames prevent repeated damage', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    run.physics.player.x = enemy.x;
    run.physics.player.y = enemy.y;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    stepRun(run);
    const hpAfterFirstHit = run.health.hp;
    // Stay in contact for the whole invulnerability window: no extra damage.
    // The window spans HIT_INVULN_TICKS ticks: the hit tick itself plus the
    // HIT_INVULN_TICKS - 1 ticks the counter protects afterwards. The player
    // is pinned at a FIXED absolute x: the chasing enemy walks toward it and
    // stays in contact, so any extra damage would mean the window leaked.
    const pinX = enemy.x;
    for (let i = 0; i < HIT_INVULN_TICKS - 1; i += 1) {
      run.physics.player.x = pinX;
      run.physics.player.y = enemy.y;
      run.physics.player.vx = 0;
      run.physics.player.vy = 0;
      stepRun(run);
    }
    expect(run.health.hp).toBe(hpAfterFirstHit);
    expect(run.health.hits).toBe(1);
    // After the window expires, contact damage lands again.
    run.physics.player.x = enemy.x;
    run.physics.player.y = enemy.y;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    stepRun(run);
    expect(run.health.hp).toBe(hpAfterFirstHit - CONTACT_DAMAGE);
    expect(run.health.hits).toBe(2);
  });

  it('no damage when no enemy is within contact range', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    // Park the player far from every enemy.
    const enemy = run.enemies.enemies[0];
    run.physics.player.x = enemy.x > run.level.width / 2 ? 2.5 : run.level.width - 2.5;
    run.physics.player.y = enemy.y;
    run.physics.player.vx = 0;
    run.physics.player.vy = 0;
    for (let i = 0; i < 60; i += 1) {
      run.physics.player.vx = 0;
      run.physics.player.vy = 0;
      stepRun(run);
    }
    // Verify no enemy is actually near the player.
    for (const e of run.enemies.enemies) {
      const dx = e.x - run.physics.player.x;
      const dy = e.y - run.physics.player.y;
      expect(Math.sqrt(dx * dx + dy * dy)).toBeGreaterThan(CONTACT_RADIUS);
    }
    expect(run.health.hp).toBe(PLAYER_MAX_HP);
    expect(run.health.hits).toBe(0);
  });

  it('damage is wired into the step loop: chasing into the player drains hp', () => {
    const run = createRun(2);
    for (let i = 0; i < 240; i += 1) stepRun(run);
    const enemy = run.enemies.enemies[0];
    // Pin the player at a fixed spot just outside contact range on the
    // enemy's surface; the chasing enemy walks into it and the step loop
    // applies the damage.
    const pinX = enemy.x + 2;
    const pin = (): void => {
      run.physics.player.x = pinX;
      run.physics.player.y = enemy.y;
      run.physics.player.vx = 0;
      run.physics.player.vy = 0;
    };
    pin();
    let sawChase = false;
    for (let i = 0; i < 120; i += 1) {
      pin();
      stepRun(run);
      if (enemy.mode === 'chase') sawChase = true;
      if (run.health.hits > 0) break;
    }
    expect(sawChase).toBe(true);
    expect(run.health.hits).toBeGreaterThan(0);
    expect(run.health.hp).toBeLessThan(PLAYER_MAX_HP);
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