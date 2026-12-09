/**
 * GravityQuest enemies: surface-bound agents.
 *
 * Enemies are bound to the surface OPPOSITE the run's gravity vector: under
 * gravity +1 (pulling down) they walk the ceiling; after a committed flip to
 * gravity -1 they fall DOWNWARD and walk the floor. Their effective gravity
 * is the inverse of the run's, so a flip relocates the entire threat board —
 * predators can drop onto the player's head or be stranded far away.
 *
 * Each enemy records the gravity sign of the surface it stands on
 * (`groundedSide`), which always equals the inverse of the run's gravity sign
 * once the enemy has settled.
 *
 * States:
 *  - 'patrol': walk back and forth inside the enemy's home room bounds,
 *              reversing direction at walls, patrol bounds, and ledge edges
 *              (the surface ahead disappears under the enemy's feet).
 *  - 'chase':  the player is within CHASE_RADIUS Manhattan distance and the
 *              enemy is grounded; the enemy walks horizontally toward the
 *              player.
 *
 * Pure data, zero DOM. Deterministic: spawning uses the seeded RNG and the
 * step is a fixed-dt integration identical to the player/loot physics.
 */

import type { Level } from './level';
import {
  FIXED_DT,
  GRAVITY_ACCEL,
  isSolid,
  type GravitySign,
  type PhysicsState,
} from './physics';
import type { Rng } from './rng';

/** Enemy behavior state. */
export type EnemyMode = 'patrol' | 'chase';

/** A single enemy: point mass in tile coordinates, surface-bound. */
export interface Enemy {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** True when resting against the surface the enemy's effective gravity pulls to. */
  grounded: boolean;
  /**
   * Gravity sign of the surface this enemy stands on: always the inverse of
   * the run's gravity sign once settled (+1 gravity -> enemies stand on the
   * ceiling -> groundedSide -1).
   */
  groundedSide: GravitySign | null;
  /** Current behavior state. */
  mode: EnemyMode;
  /** Horizontal patrol direction while patrolling. */
  patrolDir: -1 | 1;
  /** Patrol bounds (inclusive tile x range of the enemy's home room). */
  patrolMin: number;
  patrolMax: number;
  /**
   * Enemy hit points. Flux-scaled loft slams (step 10) deal damage here;
   * an enemy at or below 0 hp is dead and removed from the state.
   */
  hp: number;
}

/** All enemies in a run. */
export interface EnemyState {
  enemies: Enemy[];
}

/** Patrol walking speed in tiles per second. */
export const PATROL_SPEED = 4.5;

/** Chase walking speed in tiles per second. */
export const CHASE_SPEED = 5.5;

/**
 * Manhattan distance (in tiles) within which a grounded enemy chases the
 * player: |dx| + |dy| <= CHASE_RADIUS.
 */
export const CHASE_RADIUS = 5;

/** Maximum player hit points at the start of a run. */
export const PLAYER_MAX_HP = 300;

/** Hit points lost per enemy contact (before invulnerability frames). */
export const CONTACT_DAMAGE = 12;

/** Contact radius in tiles: an enemy within this Euclidean distance of the
 * player's point mass deals damage on contact. */
export const CONTACT_RADIUS = 0.9;

/** Ticks of invulnerability granted to the player after taking a hit. */
export const HIT_INVULN_TICKS = 60;

/** Enemy hit points at spawn. */
export const ENEMY_MAX_HP = 30;

/** The player's health state, carried by the run. */
export interface PlayerHealth {
  /** Current hit points, in [0, maxHp]. */
  hp: number;
  /** Maximum hit points. */
  maxHp: number;
  /** Remaining invulnerability ticks after the most recent hit (0 = vulnerable). */
  invulnTicks: number;
  /** Total hit points lost this run. */
  damageTaken: number;
  /** Number of hits taken this run. */
  hits: number;
}

/** Create a fresh, full-health player. */
export function createPlayerHealth(): PlayerHealth {
  return {
    hp: PLAYER_MAX_HP,
    maxHp: PLAYER_MAX_HP,
    invulnTicks: 0,
    damageTaken: 0,
    hits: 0,
  };
}

/**
 * Resolve enemy contact damage for one tick. An enemy within CONTACT_RADIUS
 * of the player deals CONTACT_DAMAGE, subject to invulnerability frames:
 * while invulnTicks > 0 no damage lands. Returns the damage dealt this tick
 * (0 when no enemy touches the player or the player is invulnerable).
 */
export function resolveEnemyContact(
  physics: PhysicsState,
  state: EnemyState,
  health: PlayerHealth,
): number {
  // Invulnerability frames are decremented by the run loop AFTER this call,
  // so a hit taken on tick T blocks damage on ticks T+1 .. T+HIT_INVULN_TICKS
  // (HIT_INVULN_TICKS protected ticks in total, counting the hit tick).
  if (health.invulnTicks > 0) return 0;
  let touching = false;
  for (const enemy of state.enemies) {
    const dx = enemy.x - physics.player.x;
    const dy = enemy.y - physics.player.y;
    if (dx * dx + dy * dy <= CONTACT_RADIUS * CONTACT_RADIUS) {
      touching = true;
      break;
    }
  }
  if (!touching) return 0;
  const dmg = Math.min(CONTACT_DAMAGE, health.hp);
  health.hp -= dmg;
  health.damageTaken += dmg;
  health.hits += 1;
  health.invulnTicks = HIT_INVULN_TICKS;
  return dmg;
}

/** True when the player is within CHASE_RADIUS Manhattan distance of a point. */
export function inDetectionRange(
  playerX: number,
  playerY: number,
  x: number,
  y: number,
): boolean {
  return Math.abs(playerX - x) + Math.abs(playerY - y) <= CHASE_RADIUS;
}

/** True when a point in tile coordinates sits inside a solid tile. */
function solidAtPoint(level: Level, x: number, y: number): boolean {
  return isSolid(level, Math.floor(x), Math.floor(y));
}

/**
 * Spawn enemies deterministically for a level: one enemy per ceiling anchor,
 * placed just below the anchor inside its home room. Patrol bounds are the
 * room's x range. Uses the provided seeded RNG so the same seed always
 * produces the same enemies.
 */
export function createEnemyState(level: Level, rng: Rng): EnemyState {
  const enemies: Enemy[] = [];
  let nextId = 1;
  for (const room of level.rooms) {
    const anchors = level.ceilingAnchors.filter(
      (a) => a.y === room.y0 - 1 && a.x >= room.x0 && a.x <= room.x1,
    );
    for (const anchor of anchors) {
      // Spawn just below the ceiling anchor; nudge down if a ledge blocks it.
      let y = anchor.y + 1.5;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (!solidAtPoint(level, anchor.x + 0.5, y)) break;
        y += 1;
      }
      enemies.push({
        id: nextId++,
        x: anchor.x + 0.5,
        y,
        vx: 0,
        vy: 0,
        grounded: false,
        groundedSide: null,
        mode: 'patrol',
        patrolDir: rng.chance(0.5) ? 1 : -1,
        patrolMin: room.x0,
        patrolMax: room.x1,
        hp: ENEMY_MAX_HP,
      });
    }
  }
  return { enemies };
}

/**
 * Remove dead enemies (hp <= 0) from the state. Called by the run loop after
 * flux-scaled damage lands (step 10 loft slams). Returns the number removed.
 */
export function reapDeadEnemies(state: EnemyState): number {
  const before = state.enemies.length;
  state.enemies = state.enemies.filter((e) => e.hp > 0);
  return before - state.enemies.length;
}

/**
 * Advance all enemies by one fixed timestep. Each enemy's effective gravity
 * is the INVERSE of the run's gravity vector, so enemies always fall toward
 * the surface opposite gravity and settle standing on it. Grounded enemies
 * patrol their room or chase the player when in range.
 */
export function stepEnemies(level: Level, physics: PhysicsState, state: EnemyState): void {
  const { player } = physics;
  // Effective gravity for enemies: opposite the run's gravity vector.
  const g = (physics.gravity * -1) as GravitySign;

  for (const enemy of state.enemies) {
    // Decide behavior: chase when the player is within CHASE_RADIUS Manhattan
    // distance and the enemy is grounded on its surface.
    const dx = player.x - enemy.x;
    const inRange = inDetectionRange(player.x, player.y, enemy.x, enemy.y);
    enemy.mode = enemy.grounded && inRange ? 'chase' : 'patrol';

    // Horizontal intent.
    if (enemy.mode === 'chase') {
      enemy.vx = dx === 0 ? 0 : Math.sign(dx) * CHASE_SPEED;
    } else {
      enemy.vx = enemy.patrolDir * PATROL_SPEED;
    }

    // Horizontal move with collision; blocked patrols turn around.
    const oldX = enemy.x;
    enemy.x += enemy.vx * FIXED_DT;
    if (solidAtPoint(level, enemy.x, enemy.y)) {
      enemy.x = oldX;
      enemy.vx = 0;
      if (enemy.mode === 'patrol') {
        enemy.patrolDir = (enemy.patrolDir * -1) as -1 | 1;
      }
    }
    // Stay inside patrol bounds.
    if (enemy.x < enemy.patrolMin + 0.5) {
      enemy.x = enemy.patrolMin + 0.5;
      if (enemy.mode === 'patrol') enemy.patrolDir = 1;
    } else if (enemy.x > enemy.patrolMax + 0.5) {
      enemy.x = enemy.patrolMax + 0.5;
      if (enemy.mode === 'patrol') enemy.patrolDir = -1;
    }

    // Ledge-edge check (patrol only): if the surface the enemy stands on ends
    // ahead — the cell one step in the enemy's gravity direction from the tile
    // ahead is no longer solid — reverse direction so the enemy never walks
    // off the edge. The probe uses the direction of travel BEFORE any
    // reversal this tick, so a wall-block reversal and a ledge-edge reversal
    // can't cancel each other out.
    if (enemy.mode === 'patrol' && enemy.grounded) {
      const travelDir = enemy.vx !== 0
        ? (Math.sign(enemy.vx) as -1 | 1)
        : enemy.patrolDir;
      const aheadX = Math.floor(enemy.x + travelDir * 0.5);
      const aheadY = Math.floor(enemy.y);
      const surfaceAhead = isSolid(level, aheadX, aheadY + g);
      if (!surfaceAhead) {
        enemy.patrolDir = (enemy.patrolDir * -1) as -1 | 1;
      }
    }

    // Re-check ground contact after the horizontal move: the enemy may have
    // walked off a ledge edge this tick. If the surface under its feet is
    // gone, it is no longer grounded (it will fall under its effective
    // gravity until it lands on the next surface).
    enemy.grounded = isSolid(level, Math.floor(enemy.x), Math.floor(enemy.y) + g);

    // Chase-mode ledge guard: a chasing enemy walks toward the player's x,
    // but never steps off its surface — if the tile ahead has no surface
    // under it, the enemy stops at the edge instead of falling.
    if (enemy.mode === 'chase' && enemy.grounded && enemy.vx !== 0) {
      const travelDir = Math.sign(enemy.vx) as -1 | 1;
      const aheadX = Math.floor(enemy.x + travelDir * 0.5);
      const aheadY = Math.floor(enemy.y);
      if (!isSolid(level, aheadX, aheadY + g)) {
        enemy.x = oldX;
        enemy.vx = 0;
      }
    }

    // Vertical move under the enemy's effective (inverse) gravity.
    enemy.vy += GRAVITY_ACCEL * g * FIXED_DT;
    enemy.y += enemy.vy * FIXED_DT;
    if (solidAtPoint(level, enemy.x, enemy.y)) {
      if (enemy.vy > 0) {
        // Landed on the top edge of the solid cell below.
        enemy.y = Math.floor(enemy.y) - 1e-4;
      } else {
        // Pressed against the bottom edge of the solid cell above.
        enemy.y = Math.floor(enemy.y) + 1 + 1e-4;
      }
      enemy.vy = 0;
    }

    // Grounded means the enemy rests against the surface its effective gravity
    // pulls toward: the tile cell one step in the enemy's gravity direction is
    // solid (same probe the player uses, so free-standing ledges count too).
    // This stays true while standing still, unlike a collision-only flag.
    enemy.grounded = isSolid(level, Math.floor(enemy.x), Math.floor(enemy.y) + g);
    // groundedSide always records the surface the enemy stands on: the
    // inverse of the run's gravity sign.
    enemy.groundedSide = g;
  }
}