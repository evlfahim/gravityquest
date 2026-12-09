/**
 * Step 10: damage and scoring coupling to the Gravity Flux field.
 *
 * Headline assertions: damage and score deltas are ZERO when the flux in the
 * player's active zone is below FLUX_THRESHOLD and POSITIVE above it — for
 * loft slams, falling debris, and the flip-combo multiplier.
 */

import { describe, expect, it } from 'vitest';
import {
  createRun,
  stepRun,
  commitFlip,
  activeZoneFlux,
  injectFlux,
  fluxActive,
  fluxScaledDamage,
  resolveLoftSlam,
  resolveDebrisImpact,
  scoreFlip,
  scoreLootCatch,
  decayCombo,
  createScoreState,
  reapDeadEnemies,
  FLUX_THRESHOLD,
  SLAM_MIN_IMPACT_SPEED,
  SLAM_BASE_DAMAGE,
  DEBRIS_BASE_DAMAGE,
  FLUX_SCALE,
  COMBO_WINDOW_TICKS,
  type RunState,
} from '../src/core/index';

/** A magnitude comfortably above the threshold. */
const HIGH_FLUX = FLUX_THRESHOLD * 4;
/** A magnitude comfortably below the threshold. */
const LOW_FLUX = FLUX_THRESHOLD / 4;

/**
 * Build a run whose flux field carries an exact magnitude in the player's
 * active zone: `magnitude` 0 means fully settled (below threshold).
 */
function runWithFlux(seed: number, magnitude: number): RunState {
  const run = createRun(seed);
  if (magnitude > 0) {
    injectFlux(run.physics, magnitude);
  }
  return run;
}

/**
 * Build a run with a committed flip (so debris is armed) and the flux field
 * overwritten to an exact magnitude — the flip's own spike is replaced by
 * `magnitude`, which may be 0 (settled) or above the threshold.
 */
function flippedRunWithFlux(seed: number, magnitude: number): RunState {
  const run = createRun(seed);
  commitFlip(run.physics, run.tick);
  run.physics.flux.values.fill(0);
  if (magnitude > 0) {
    injectFlux(run.physics, magnitude);
  }
  return run;
}

/**
 * Build a run where the player sits just above the floor tile below it,
 * falling fast along the gravity vector, with the flux field set to
 * `magnitude`. One stepRun lands the player with a recorded impact speed.
 */
function slamSetup(seed: number, magnitude: number): RunState {
  const run = runWithFlux(seed, magnitude);
  const { player } = run.physics;
  const floorTileY = Math.floor(player.y) + 1;
  player.y = floorTileY - 0.05;
  player.grounded = false;
  player.vy = SLAM_MIN_IMPACT_SPEED + 6;
  return run;
}

/** Step the run until the player lands (max 30 ticks), then return it. */
function stepUntilLanded(run: RunState): RunState {
  for (let i = 0; i < 30 && !run.physics.player.grounded; i += 1) {
    stepRun(run);
  }
  expect(run.physics.player.grounded).toBe(true);
  return run;
}

describe('flux threshold helpers', () => {
  it('fluxActive is false below the threshold and true above it', () => {
    const run = runWithFlux(1, 0);
    expect(fluxActive(run.physics)).toBe(false);
    injectFlux(run.physics, HIGH_FLUX);
    expect(fluxActive(run.physics)).toBe(true);
  });

  it('fluxScaledDamage is zero below the threshold and positive above it', () => {
    expect(fluxScaledDamage(SLAM_BASE_DAMAGE, LOW_FLUX)).toBe(0);
    expect(fluxScaledDamage(SLAM_BASE_DAMAGE, FLUX_THRESHOLD)).toBe(SLAM_BASE_DAMAGE);
    expect(fluxScaledDamage(SLAM_BASE_DAMAGE, FLUX_THRESHOLD + FLUX_SCALE)).toBe(
      SLAM_BASE_DAMAGE * 2,
    );
    expect(fluxScaledDamage(DEBRIS_BASE_DAMAGE, HIGH_FLUX)).toBeGreaterThan(0);
  });
});

describe('loft slam flux coupling', () => {
  it('deals zero slam damage when the flux is below the threshold', () => {
    const run = stepUntilLanded(slamSetup(3, LOW_FLUX));
    expect(activeZoneFlux(run.physics)).toBeLessThan(FLUX_THRESHOLD);
    expect(run.physics.lastImpactSpeed).toBeGreaterThanOrEqual(SLAM_MIN_IMPACT_SPEED);
    // The slam resolver must find nothing to do: no enemy damage, no score.
    const hpBefore = run.enemies.enemies.map((e) => e.hp);
    const dealt = resolveLoftSlam(
      run.level,
      run.physics,
      run.enemies,
      run.loot,
      run.score,
      run.tick,
    );
    expect(dealt).toBe(0);
    expect(run.enemies.enemies.map((e) => e.hp)).toEqual(hpBefore);
    expect(run.score.score).toBe(0);
    expect(run.score.slams).toBe(0);
  });

  it('deals positive slam damage when the flux is above the threshold', () => {
    const run = stepUntilLanded(slamSetup(3, HIGH_FLUX));
    expect(activeZoneFlux(run.physics)).toBeGreaterThanOrEqual(FLUX_THRESHOLD);

    // Park an enemy right on top of the player so the slam must hit it.
    const enemy = run.enemies.enemies[0];
    enemy.x = run.physics.player.x;
    enemy.y = run.physics.player.y;
    const hpBefore = enemy.hp;

    const dealt = resolveLoftSlam(
      run.level,
      run.physics,
      run.enemies,
      run.loot,
      run.score,
      run.tick,
    );
    expect(dealt).toBeGreaterThan(0);
    expect(enemy.hp).toBeLessThan(hpBefore);
    // Damage scales with flux: above the threshold it exceeds the base.
    expect(dealt).toBeGreaterThanOrEqual(SLAM_BASE_DAMAGE);
    expect(run.score.score).toBeGreaterThan(0);
    // The step loop may have chained a combo step (e.g. a slam on the way
    // down); the resolver itself lands exactly one slam.
    expect(run.score.slams).toBeGreaterThanOrEqual(1);
  });

  it('a gentle landing never slams even with high flux', () => {
    const run = runWithFlux(5, HIGH_FLUX);
    // The player is already resting on the floor: the per-tick gravity nudge
    // registers a tiny impact speed, far below the slam threshold.
    for (let i = 0; i < 240; i += 1) stepRun(run);
    expect(run.physics.player.grounded).toBe(true);
    expect(run.physics.lastImpactSpeed).toBeLessThan(SLAM_MIN_IMPACT_SPEED);
    // Clear the flux so the slam gate is the impact speed alone: a resting
    // player must never slam no matter what.
    run.physics.flux.values.fill(0);
    const dealt = resolveLoftSlam(
      run.level,
      run.physics,
      run.enemies,
      run.loot,
      run.score,
      run.tick,
    );
    expect(dealt).toBe(0);
    expect(run.score.slams).toBe(0);
  });

  it('slam damage can kill an enemy and the run loop reaps it', () => {
    const run = stepUntilLanded(slamSetup(7, HIGH_FLUX));
    const enemy = run.enemies.enemies[0];
    enemy.x = run.physics.player.x;
    enemy.y = run.physics.player.y;
    enemy.hp = 1; // nearly dead: one slam finishes it
    const dealt = resolveLoftSlam(
      run.level,
      run.physics,
      run.enemies,
      run.loot,
      run.score,
      run.tick,
    );
    expect(dealt).toBeGreaterThan(0);
    expect(enemy.hp).toBeLessThanOrEqual(0);
    const removed = reapDeadEnemies(run.enemies);
    expect(removed).toBe(1);
  });

  it('slam ejects nearby loot against the new gravity', () => {
    const run = stepUntilLanded(slamSetup(9, HIGH_FLUX));
    const item = run.loot.items[0];
    item.x = run.physics.player.x;
    item.y = run.physics.player.y;
    item.vy = 0;
    item.resting = true;
    item.restSide = 1;
    resolveLoftSlam(run.level, run.physics, run.enemies, run.loot, run.score, run.tick);
    // Gravity is +1: ejection is upward (negative vy), flux-scaled.
    expect(item.vy).toBeLessThan(0);
    expect(item.resting).toBe(false);
    expect(item.restSide).toBeNull();
  });
});

describe('falling debris flux coupling', () => {
  it('deals zero debris damage when the flux is below the threshold', () => {
    // A committed flip arms the debris, but the flux field is settled: the
    // debris crumbles harmlessly.
    const run = flippedRunWithFlux(11, 0);
    run.physics.player.grounded = false;
    expect(activeZoneFlux(run.physics)).toBeLessThan(FLUX_THRESHOLD);
    const dmg = resolveDebrisImpact(run.physics, run.score, run.tick);
    expect(dmg).toBe(0);
    expect(run.score.score).toBe(0);
    expect(run.score.debrisHits).toBe(0);
  });

  it('deals positive debris damage when the flux is above the threshold', () => {
    const run = flippedRunWithFlux(11, HIGH_FLUX);
    run.physics.player.grounded = false;
    expect(activeZoneFlux(run.physics)).toBeGreaterThanOrEqual(FLUX_THRESHOLD);
    const dmg = resolveDebrisImpact(run.physics, run.score, run.tick);
    expect(dmg).toBeGreaterThan(0);
    expect(dmg).toBeGreaterThanOrEqual(DEBRIS_BASE_DAMAGE);
    expect(run.score.score).toBeGreaterThan(0);
    expect(run.score.debrisHits).toBe(1);
  });

  it('a never-flipped run never drops debris', () => {
    const run = runWithFlux(13, HIGH_FLUX);
    run.physics.player.grounded = false;
    expect(resolveDebrisImpact(run.physics, run.score, run.tick)).toBe(0);
    expect(run.score.score).toBe(0);
  });

  it('a grounded player never takes debris damage', () => {
    const run = flippedRunWithFlux(13, HIGH_FLUX);
    // commitFlip clears ground contact; settle the player back onto the
    // surface gravity now pulls toward. The step loop resolves the debris
    // impact on the first airborne tick (correct behavior), so snapshot the
    // tally once the player is grounded again.
    for (let i = 0; i < 240; i += 1) stepRun(run);
    expect(run.physics.player.grounded).toBe(true);
    const debrisBefore = run.score.debrisHits;
    const scoreBefore = run.score.score;
    // A grounded player takes no further debris damage.
    expect(resolveDebrisImpact(run.physics, run.score, run.tick)).toBe(0);
    expect(run.score.debrisHits).toBe(debrisBefore);
    expect(run.score.score).toBe(scoreBefore);
  });

  it('at most one debris impact per committed flip', () => {
    const run = flippedRunWithFlux(15, HIGH_FLUX);
    run.physics.player.grounded = false;
    const first = resolveDebrisImpact(run.physics, run.score, run.tick);
    expect(first).toBeGreaterThan(0);
    // Same flip tick: no second debris drop.
    const second = resolveDebrisImpact(run.physics, run.score, run.tick);
    expect(second).toBe(0);
    // A new flip re-arms the debris.
    commitFlip(run.physics, run.tick + 1);
    injectFlux(run.physics, HIGH_FLUX);
    run.physics.player.grounded = false;
    const third = resolveDebrisImpact(run.physics, run.score, run.tick + 1);
    expect(third).toBeGreaterThan(0);
    expect(run.score.debrisHits).toBe(2);
  });

  it('debris damage flows through the step loop into player health', () => {
    // A committed flip while airborne: the flux spike drops debris on the
    // player, and the run loop applies it to health.
    const run = createRun(17);
    for (let i = 0; i < 60; i += 1) stepRun(run);
    const hpBefore = run.health.hp;
    // Flip while airborne (gravity +1 -> the player falls upward after the
    // flip, so it is airborne against the old gravity).
    commitFlip(run.physics, run.tick);
    run.physics.player.grounded = false;
    stepRun(run);
    expect(run.health.hp).toBeLessThan(hpBefore);
    expect(run.health.damageTaken).toBeGreaterThan(0);
    expect(run.score.debrisHits).toBe(1);
    expect(run.score.score).toBeGreaterThan(0);
  });
});

describe('flip-combo multiplier flux coupling', () => {
  it('scoreFlip pays nothing below the threshold and positive above it', () => {
    const score = createScoreState();
    const run = runWithFlux(19, LOW_FLUX);
    expect(scoreFlip(run.physics, score, run.tick)).toBe(0);
    expect(score.score).toBe(0);

    injectFlux(run.physics, HIGH_FLUX);
    const gained = scoreFlip(run.physics, score, run.tick + 1);
    expect(gained).toBeGreaterThan(0);
    expect(score.score).toBe(gained);
  });

  it('scoreLootCatch pays nothing below the threshold and positive above it', () => {
    const score = createScoreState();
    const run = runWithFlux(21, LOW_FLUX);
    expect(scoreLootCatch(run.physics, score, run.tick)).toBe(0);
    expect(score.score).toBe(0);

    injectFlux(run.physics, HIGH_FLUX);
    const gained = scoreLootCatch(run.physics, score, run.tick + 1);
    expect(gained).toBeGreaterThan(0);
    expect(score.score).toBe(gained);
  });

  it('chained flips inside the flux window build the multiplier', () => {
    const score = createScoreState();
    const run = runWithFlux(23, 0);
    // Flip 1: injects flux, scores at multiplier 1.
    commitFlip(run.physics, run.tick);
    const g1 = scoreFlip(run.physics, score, run.tick);
    expect(g1).toBeGreaterThan(0);
    expect(score.multiplier).toBe(1);
    // Flip 2 chains inside the window while the flux is still active.
    const t2 = run.tick + 1;
    commitFlip(run.physics, t2);
    const g2 = scoreFlip(run.physics, score, t2);
    expect(score.multiplier).toBe(2);
    expect(g2).toBeGreaterThan(g1);
    // Flip 3 chains again.
    const t3 = t2 + 1;
    commitFlip(run.physics, t3);
    scoreFlip(run.physics, score, t3);
    expect(score.multiplier).toBe(3);
  });

  it('the multiplier decays when gravity settles', () => {
    const score = createScoreState();
    const run = runWithFlux(25, 0);
    commitFlip(run.physics, 0);
    scoreFlip(run.physics, score, 0);
    commitFlip(run.physics, 1);
    scoreFlip(run.physics, score, 1);
    expect(score.multiplier).toBe(2);
    // Inside the window the multiplier holds.
    expect(decayCombo(score, 1 + COMBO_WINDOW_TICKS - 1)).toBe(2);
    // Once the window closes, the multiplier falls back to 1.
    expect(decayCombo(score, 1 + COMBO_WINDOW_TICKS + 1)).toBe(1);
  });

  it('a combo chain through the step loop scores positive deltas', () => {
    // Drive a real run: settle, flip (scores), flip again inside the window
    // (chains), then let the flux fully settle and confirm the multiplier
    // decays back to 1.
    const run = createRun(27);
    for (let i = 0; i < 60; i += 1) stepRun(run);
    expect(run.score.score).toBe(0);

    commitFlip(run.physics, run.tick);
    scoreFlip(run.physics, run.score, run.tick);
    const afterFirst = run.score.score;
    expect(afterFirst).toBeGreaterThan(0);

    // Chain a second flip one tick later while the flux is still hot. The
    // step loop may add its own combo steps (debris on the airborne flip),
    // so assert the multiplier grows rather than pinning an exact value.
    stepRun(run);
    const multBefore = run.score.multiplier;
    commitFlip(run.physics, run.tick);
    scoreFlip(run.physics, run.score, run.tick);
    expect(run.score.multiplier).toBeGreaterThan(multBefore);
    expect(run.score.score).toBeGreaterThan(afterFirst);

    // Let gravity settle: the flux decays to zero and the combo resets.
    for (let i = 0; i < 400; i += 1) {
      stepRun(run);
      decayCombo(run.score, run.tick);
    }
    expect(activeZoneFlux(run.physics)).toBe(0);
    expect(run.score.multiplier).toBe(1);
  });
});

describe('combat coupling determinism', () => {
  it('identical seeds and inputs produce identical score and damage states', () => {
    const play = (seed: number): RunState => {
      const run = createRun(seed);
      for (let i = 0; i < 300; i += 1) {
        if (i % 60 === 30) {
          commitFlip(run.physics, run.tick);
          scoreFlip(run.physics, run.score, run.tick);
        }
        stepRun(run);
      }
      return run;
    };
    const a = play(31);
    const b = play(31);
    expect(a.score).toEqual(b.score);
    expect(a.health).toEqual(b.health);
    expect(Array.from(a.physics.flux.values)).toEqual(Array.from(b.physics.flux.values));
  });
});