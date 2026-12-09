/**
 * GravityQuest gravity + physics model.
 *
 * Pure data, zero DOM. Contains:
 *  - the run's single gravity vector (a sign: +1 pulls down, -1 pulls up)
 *  - a fixed-dt physics step that integrates the player against the tile grid
 *  - the per-cell Gravity Flux numeric field: a committed flip spikes flux in
 *    the player's active zone and every tick the field decays toward zero.
 *
 * Later steps build on this: flip-charge gating (step 4), loot inheriting the
 * gravity vector (step 5), ceiling-walking enemies (step 6), and flux-coupled
 * damage/scoring (step 7).
 */

import type { Level } from './level';
import { Tile } from './level';

/** Fixed simulation timestep in seconds. All physics advances in these units. */
export const FIXED_DT = 1 / 60;

/** Gravitational acceleration magnitude in tiles per second squared. */
export const GRAVITY_ACCEL = 42;

/** Horizontal movement speed in tiles per second (used by later input steps). */
export const MOVE_SPEED = 8;

/** Flux injected into the player's active zone by a committed flip. */
export const FLUX_INJECT = 120;

/** Radius (in tiles) of the player's active zone for flux injection. */
export const FLUX_RADIUS = 3;

/** Per-tick multiplicative decay of the flux field toward zero. */
export const FLUX_DECAY = 0.96;

/** Flux values below this are snapped to zero to keep the field clean. */
export const FLUX_EPSILON = 0.01;

/**
 * Meaningful-threshold constant: flux at or above this counts as "active".
 * Tests and later combat/scoring coupling compare against this.
 */
export const FLUX_THRESHOLD = 40;

/** The run's gravity vector: +1 pulls toward +y (down), -1 pulls toward -y. */
export type GravitySign = 1 | -1;

/** The player body: position in tile coordinates (point mass), velocity. */
export interface PlayerBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** True when the player is resting against the surface gravity pulls to. */
  grounded: boolean;
}

/** Per-cell Gravity Flux field, row-major, width * height entries. */
export interface FluxField {
  width: number;
  height: number;
  /** Signed flux magnitude per cell. */
  values: Float32Array;
}

/** Physics state carried by a run. */
export interface PhysicsState {
  gravity: GravitySign;
  player: PlayerBody;
  flux: FluxField;
  /** Tick index of the most recent committed flip (-1 if never flipped). */
  lastFlipTick: number;
  /**
   * Speed (tiles/second) the player hit the surface with on the most recent
   * landing tick, reset to 0 on every other tick. The loft-slam resolver
   * (step 10) reads this to tell a fast slam from a gentle landing.
   */
  lastImpactSpeed: number;
}

/** Create the flux field for a level, all zeros. */
export function createFluxField(level: Level): FluxField {
  return {
    width: level.width,
    height: level.height,
    values: new Float32Array(level.width * level.height),
  };
}

/** Create initial physics state: player standing on the spawn floor. */
export function createPhysicsState(level: Level): PhysicsState {
  return {
    gravity: 1,
    player: {
      x: level.spawn.x + 0.5,
      y: level.spawn.y + 0.5,
      vx: 0,
      vy: 0,
      grounded: true,
    },
    flux: createFluxField(level),
    lastFlipTick: -1,
    lastImpactSpeed: 0,
  };
}

/** True when a tile coordinate is solid (grid walls/floors/ceilings or ledges). */
export function isSolid(level: Level, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) {
    return true; // out of bounds is solid
  }
  const t = level.grid[ty * level.width + tx];
  if (t === Tile.Wall || t === Tile.Floor || t === Tile.Ceiling) {
    return true;
  }
  // Free-standing ledge platforms are solid too.
  for (const ledge of level.ledges) {
    if (ty === ledge.y && tx >= ledge.x && tx < ledge.x + ledge.width) {
      return true;
    }
  }
  return false;
}

/** True when a point in tile coordinates sits inside a solid tile. */
function solidAtPoint(level: Level, x: number, y: number): boolean {
  return isSolid(level, Math.floor(x), Math.floor(y));
}

/**
 * Inject flux magnitude into the player's active zone (a disc of radius
 * FLUX_RADIUS around the player), with linear falloff toward the rim.
 */
export function injectFlux(state: PhysicsState, magnitude: number): void {
  const { player, flux } = state;
  const cx = Math.floor(player.x);
  const cy = Math.floor(player.y);
  for (let dy = -FLUX_RADIUS; dy <= FLUX_RADIUS; dy += 1) {
    for (let dx = -FLUX_RADIUS; dx <= FLUX_RADIUS; dx += 1) {
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > FLUX_RADIUS) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= flux.width || y >= flux.height) continue;
      const falloff = 1 - dist / (FLUX_RADIUS + 1);
      flux.values[y * flux.width + x] += magnitude * falloff;
    }
  }
}

/** Sample the flux at a tile coordinate (0 outside the field). */
export function sampleFlux(state: PhysicsState, tx: number, ty: number): number {
  const { flux } = state;
  if (tx < 0 || ty < 0 || tx >= flux.width || ty >= flux.height) return 0;
  return flux.values[ty * flux.width + tx];
}

/**
 * Maximum |flux| inside the player's active zone. This is the value combat,
 * loot ejection, and score multipliers couple to in later steps.
 */
export function activeZoneFlux(state: PhysicsState): number {
  const cx = Math.floor(state.player.x);
  const cy = Math.floor(state.player.y);
  let max = 0;
  for (let dy = -FLUX_RADIUS; dy <= FLUX_RADIUS; dy += 1) {
    for (let dx = -FLUX_RADIUS; dx <= FLUX_RADIUS; dx += 1) {
      if (dx * dx + dy * dy > FLUX_RADIUS * FLUX_RADIUS) continue;
      const v = Math.abs(sampleFlux(state, cx + dx, cy + dy));
      if (v > max) max = v;
    }
  }
  return max;
}

/**
 * Commit a gravity flip: the single gravity vector reverses sign and the
 * player's active zone spikes with flux. This is the primitive that step 4
 * gates behind sustained-input charge; nothing here checks charge yet.
 */
export function commitFlip(state: PhysicsState, tick: number): void {
  state.gravity = (state.gravity * -1) as GravitySign;
  state.lastFlipTick = tick;
  injectFlux(state, FLUX_INJECT);
  // The player loses ground contact: gravity now pulls the other way.
  state.player.grounded = false;
}

/** Decay the whole flux field toward zero by one tick. */
function decayFlux(flux: FluxField): void {
  const v = flux.values;
  for (let i = 0; i < v.length; i += 1) {
    const next = v[i] * FLUX_DECAY;
    v[i] = Math.abs(next) < FLUX_EPSILON ? 0 : next;
  }
}

/**
 * Advance the simulation by exactly one fixed timestep.
 *
 * Order per tick: integrate gravity into velocity, move the player with
 * axis-separated collision against solid tiles, then decay the flux field.
 * Deterministic: same state in, same state out.
 */
export function stepPhysics(level: Level, state: PhysicsState): void {
  const { player } = state;

  // Impact speed is only meaningful on the tick the player lands; clear it
  // first so a slam resolver reading it after this step sees only this tick's
  // landing.
  state.lastImpactSpeed = 0;

  // Gravity accelerates the player along the gravity vector.
  player.vy += GRAVITY_ACCEL * state.gravity * FIXED_DT;

  // Horizontal move (vx is driven by input in later steps; integrate anyway).
  const oldX = player.x;
  player.x += player.vx * FIXED_DT;
  if (solidAtPoint(level, player.x, player.y)) {
    player.x = oldX;
    player.vx = 0;
  }

  // Vertical move with surface snapping.
  player.y += player.vy * FIXED_DT;
  if (solidAtPoint(level, player.x, player.y)) {
    // Record the impact speed BEFORE zeroing it: the loft-slam resolver
    // couples damage to how fast the player hit the surface.
    state.lastImpactSpeed = Math.abs(player.vy);
    if (player.vy > 0) {
      // Landed on the top edge of the solid cell below.
      player.y = Math.floor(player.y) - 1e-4;
    } else {
      // Pressed against the bottom edge of the solid cell above.
      player.y = Math.floor(player.y) + 1 + 1e-4;
    }
    player.vy = 0;
  }
  // Grounded means resting against the surface gravity pulls toward: the
  // tile cell one step in the gravity direction from the player's cell is
  // solid (floor below for gravity +1, ceiling above for gravity -1).
  player.grounded = isSolid(level, Math.floor(player.x), Math.floor(player.y) + state.gravity);

  // Flux decays every tick.
  decayFlux(state.flux);
}