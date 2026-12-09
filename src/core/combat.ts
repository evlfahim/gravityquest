/**
 * GravityQuest combat + scoring coupling.
 *
 * Everything that hurts or rewards scales from the Gravity Flux magnitude in
 * the player's active zone:
 *
 *  - LOFT SLAM: landing on the surface gravity pulls to while falling fast
 *    slams the player into it. The slam deals flux-scaled damage to nearby
 *    enemies and ejects nearby loot against the new gravity with flux-scaled
 *    speed. Below the flux threshold nothing happens.
 *  - FALLING DEBRIS: a flip while the player is airborne drops ceiling
 *    debris on the player's head. The impact damage scales with the flux
 *    magnitude the flip injected; below the threshold the debris crumbles
 *    harmlessly. At most one debris impact per committed flip.
 *  - FLIP-COMBO MULTIPLIER: chaining flips, catches, and slams inside a flux
 *    window builds a score multiplier that decays once gravity settles.
 *    Score deltas are zero while the flux is below threshold and positive
 *    above it.
 *
 * Pure data, zero DOM. Deterministic: no RNG is used anywhere in this module.
 */

import type { Level } from './level';
import {
  FLUX_THRESHOLD,
  activeZoneFlux,
  type PhysicsState,
} from './physics';
import type { LootState } from './loot';
import type { EnemyState } from './enemies';

/**
 * Impact speed (tiles/second) at or above which a landing counts as a loft
 * slam: the player must have hit the surface gravity pulls to while falling
 * fast along it.
 */
export const SLAM_MIN_IMPACT_SPEED = 12;

/** Radius (tiles) of the loft slam impact: enemies and loot inside take effect. */
export const SLAM_RADIUS = 2.5;

/** Base damage of a loft slam at the flux threshold (scales up with flux). */
export const SLAM_BASE_DAMAGE = 10;

/** Base debris impact damage at the flux threshold (scales up with flux). */
export const DEBRIS_BASE_DAMAGE = 8;

/**
 * Flux magnitude at which a slam or debris impact reaches double damage.
 * Damage = base * (1 + (flux - FLUX_THRESHOLD) / FLUX_SCALE).
 */
export const FLUX_SCALE = 80;

/** Ticks after a combo event inside which chained events keep the combo. */
export const COMBO_WINDOW_TICKS = 90;

/** Base score for a flip-chain combo step (only scored while flux is active). */
export const COMBO_BASE_SCORE = 25;

/** Base score for a loft slam (only scored while flux is active). */
export const SLAM_BASE_SCORE = 40;

/** Base score for surviving a debris impact (only scored while flux is active). */
export const DEBRIS_BASE_SCORE = 15;

/** Base score for a loot catch (only scored while flux is active). */
export const LOOT_BASE_SCORE = 10;

/**
 * The run's score + combo state. The multiplier is 1 when the combo is
 * inactive (flux settled) and grows by 1 per chained event inside the flux
 * window.
 */
export interface ScoreState {
  /** Total run score. */
  score: number;
  /** Current score multiplier (>= 1). */
  multiplier: number;
  /** Tick of the most recent combo event (-1 if none yet). */
  lastComboTick: number;
  /** Flip tick of the most recent resolved debris impact (null if none). */
  lastDebrisFlipTick: number | null;
  /** Total loft slams landed this run. */
  slams: number;
  /** Total debris impacts taken this run. */
  debrisHits: number;
}

/** Create a fresh score state. */
export function createScoreState(): ScoreState {
  return {
    score: 0,
    multiplier: 1,
    lastComboTick: -1,
    lastDebrisFlipTick: null,
    slams: 0,
    debrisHits: 0,
  };
}

/** True when the flux magnitude in the player's active zone is "active". */
export function fluxActive(physics: PhysicsState): boolean {
  return activeZoneFlux(physics) >= FLUX_THRESHOLD;
}

/**
 * Scale a base damage value by the flux magnitude: at the threshold the base
 * applies, and every FLUX_SCALE of flux above it adds another 100%. Below the
 * threshold the scaled damage is zero — no flux, no damage.
 */
export function fluxScaledDamage(base: number, flux: number): number {
  if (flux < FLUX_THRESHOLD) return 0;
  return base * (1 + (flux - FLUX_THRESHOLD) / FLUX_SCALE);
}

/** True when the combo window is still open at `tick`. */
function comboWindowOpen(score: ScoreState, tick: number): boolean {
  return (
    score.lastComboTick >= 0 &&
    tick - score.lastComboTick <= COMBO_WINDOW_TICKS
  );
}

/**
 * Record a combo event at `tick`. The multiplier grows by 1 when the event
 * chains inside the flux window (and the flux is active), otherwise the
 * combo restarts at 1. Returns the multiplier applied to this event.
 */
export function comboStep(score: ScoreState, physics: PhysicsState, tick: number): number {
  if (comboWindowOpen(score, tick) && fluxActive(physics)) {
    score.multiplier += 1;
  } else {
    score.multiplier = 1;
  }
  score.lastComboTick = tick;
  return score.multiplier;
}

/**
 * Decay the combo once gravity settles: when the flux window has closed, the
 * multiplier falls back to 1. Returns the multiplier after decay.
 */
export function decayCombo(score: ScoreState, tick: number): number {
  if (score.multiplier > 1 && !comboWindowOpen(score, tick)) {
    score.multiplier = 1;
  }
  return score.multiplier;
}

/**
 * Resolve a loft slam for one tick. A slam requires:
 *  - the player hit the surface gravity pulls to this tick while falling at
 *    least SLAM_MIN_IMPACT_SPEED along it (physics.lastImpactSpeed),
 *  - the player grounded on that surface,
 *  - the flux in the active zone at or above FLUX_THRESHOLD.
 *
 * On a slam: enemies within SLAM_RADIUS take flux-scaled damage (an enemy at
 * or below 0 hp is dead; the run loop reaps it), loot within SLAM_RADIUS is
 * ejected against the new gravity with flux-scaled speed, and the score gains
 * SLAM_BASE_SCORE * multiplier. Returns the total enemy damage dealt
 * (0 when no slam landed).
 */
export function resolveLoftSlam(
  level: Level,
  physics: PhysicsState,
  enemies: EnemyState,
  loot: LootState,
  score: ScoreState,
  tick: number,
): number {
  const { player } = physics;
  void level; // kept in the signature for symmetry with the other resolvers
  // The player must have just hit the surface gravity pulls to, fast.
  if (!player.grounded) return 0;
  if (physics.lastImpactSpeed < SLAM_MIN_IMPACT_SPEED) return 0;

  const flux = activeZoneFlux(physics);
  if (flux < FLUX_THRESHOLD) return 0;

  const dmg = fluxScaledDamage(SLAM_BASE_DAMAGE, flux);
  let dealt = 0;
  for (const enemy of enemies.enemies) {
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    if (dx * dx + dy * dy <= SLAM_RADIUS * SLAM_RADIUS) {
      enemy.hp -= dmg;
      dealt += dmg;
    }
  }
  // Loot ejection: items near the impact are lofted against the new gravity,
  // with ejection speed scaled by the flux magnitude.
  for (const item of loot.items) {
    const dx = item.x - player.x;
    const dy = item.y - player.y;
    if (dx * dx + dy * dy <= SLAM_RADIUS * SLAM_RADIUS) {
      item.vy = -physics.gravity * (6 + flux / 20);
      item.resting = false;
      item.restSide = null;
    }
  }

  const mult = comboStep(score, physics, tick);
  score.score += SLAM_BASE_SCORE * mult;
  score.slams += 1;
  return dealt;
}

/**
 * Resolve falling debris for one tick. A flip while the player is airborne
 * drops ceiling debris on the player's head: the impact damage scales with
 * the flux magnitude the flip injected. Below the flux threshold the debris
 * crumbles harmlessly (no damage, no score). At most one debris impact per
 * committed flip. Returns the damage dealt to the player this tick
 * (0 when harmless or already resolved for this flip).
 */
export function resolveDebrisImpact(
  physics: PhysicsState,
  score: ScoreState,
  tick: number,
): number {
  const { player } = physics;
  // Debris only drops on a committed flip while the player is airborne:
  // mid-fall against the surface gravity just released. A never-flipped run
  // (lastFlipTick -1) has no pending debris.
  if (physics.lastFlipTick < 0) return 0;
  if (player.grounded) return 0;
  // One debris impact per committed flip.
  if (physics.lastFlipTick === score.lastDebrisFlipTick) return 0;

  const flux = activeZoneFlux(physics);
  if (flux < FLUX_THRESHOLD) return 0;

  const dmg = fluxScaledDamage(DEBRIS_BASE_DAMAGE, flux);
  const mult = comboStep(score, physics, tick);
  score.score += DEBRIS_BASE_SCORE * mult;
  score.debrisHits += 1;
  score.lastDebrisFlipTick = physics.lastFlipTick;
  return dmg;
}

/**
 * Score a loot catch. Score deltas are zero while the flux is below the
 * threshold and positive above it: catching loot in a settled field is worth
 * nothing, catching it inside a flux window pays base * multiplier.
 * Returns the score gained (0 when the flux is below threshold).
 */
export function scoreLootCatch(
  physics: PhysicsState,
  score: ScoreState,
  tick: number,
): number {
  const flux = activeZoneFlux(physics);
  if (flux < FLUX_THRESHOLD) return 0;
  const mult = comboStep(score, physics, tick);
  const gained = LOOT_BASE_SCORE * mult;
  score.score += gained;
  return gained;
}

/**
 * Score a committed flip: the flip itself chains the combo and pays
 * COMBO_BASE_SCORE * multiplier — but only while the flux is active. A flip
 * into a settled field (flux below threshold) scores nothing.
 * Returns the score gained (0 when the flux is below threshold).
 */
export function scoreFlip(
  physics: PhysicsState,
  score: ScoreState,
  tick: number,
): number {
  const flux = activeZoneFlux(physics);
  if (flux < FLUX_THRESHOLD) return 0;
  const mult = comboStep(score, physics, tick);
  const gained = COMBO_BASE_SCORE * mult;
  score.score += gained;
  return gained;
}

/**
 * Per-tick combat bookkeeping for the run loop: decay the combo when the
 * flux window closes. Returns the combo multiplier after decay.
 */
export function stepCombat(score: ScoreState, tick: number): number {
  decayCombo(score, tick);
  return score.multiplier;
}