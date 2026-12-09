/**
 * GravityQuest loot physics.
 *
 * Loot items are point masses that inherit the run's current gravity vector:
 * they fall toward the surface gravity pulls to, and after a committed flip
 * they fall UPWARD and settle on the opposite surface. An item records the
 * gravity sign it rested under (`restSide`), so its resting side flips with
 * the gravity sign. Items are collectible only from their resting side: the
 * player must be grounded on the same surface the item settled on.
 *
 * Pure data, zero DOM. Deterministic: spawning uses the seeded RNG and the
 * step is a fixed-dt integration identical to the player physics.
 */

import type { Level } from './level';
import { Tile } from './level';
import {
  FIXED_DT,
  GRAVITY_ACCEL,
  isSolid,
  type GravitySign,
  type PhysicsState,
} from './physics';
import type { Rng } from './rng';

/** Item kinds. Purely cosmetic data; physics treats them identically. */
export type LootKind = 'coin' | 'gem' | 'relic';

/** A single loot item: point mass in tile coordinates. */
export interface LootItem {
  id: number;
  kind: LootKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** True when the item is resting against the surface gravity pulls to. */
  resting: boolean;
  /**
   * Gravity sign the item settled under: +1 means it rests on the floor
   * below, -1 means it rests on the ceiling above. Flips with gravity.
   */
  restSide: GravitySign | null;
}

/** All loot in a run. */
export interface LootState {
  items: LootItem[];
  /** How many items have been collected this run. */
  collected: number;
}

/** Distance (in tiles) within which a resting item can be collected. */
export const LOOT_PICKUP_RADIUS = 1.2;

/** Loot items per room at spawn time. */
const LOOT_PER_ROOM = 2;

const KINDS: LootKind[] = ['coin', 'gem', 'relic'];

/** True when a point in tile coordinates sits inside a solid tile. */
function solidAtPoint(level: Level, x: number, y: number): boolean {
  return isSolid(level, Math.floor(x), Math.floor(y));
}

/**
 * Spawn loot deterministically for a level: LOOT_PER_ROOM items per room,
 * placed in random empty interior cells just above the room floor. Uses the
 * provided seeded RNG so the same seed always produces the same loot.
 */
export function createLootState(level: Level, rng: Rng): LootState {
  const items: LootItem[] = [];
  let nextId = 1;
  for (const room of level.rooms) {
    for (let n = 0; n < LOOT_PER_ROOM; n += 1) {
      // Pick a random empty interior cell one row above the room floor.
      let x = room.x0;
      let y = room.y1;
      for (let attempt = 0; attempt < 16; attempt += 1) {
        const cx = rng.nextInt(room.x0, room.x1);
        const cy = rng.nextInt(room.y0, room.y1);
        if (level.grid[cy * level.width + cx] === Tile.Empty) {
          x = cx;
          y = cy;
          break;
        }
      }
      items.push({
        id: nextId++,
        kind: KINDS[rng.nextInt(0, KINDS.length - 1)],
        x: x + 0.5,
        y: y + 0.5,
        vx: 0,
        vy: 0,
        resting: false,
        restSide: null,
      });
    }
  }
  return { items, collected: 0 };
}

/**
 * Advance all loot by one fixed timestep. Items inherit the current gravity
 * vector: they accelerate along it, collide with solid tiles using the same
 * axis-separated snapping as the player, and record the gravity sign they
 * settled under when they come to rest.
 */
export function stepLoot(level: Level, physics: PhysicsState, loot: LootState): void {
  for (const item of loot.items) {
    // Loot inherits the run's gravity vector.
    item.vy += GRAVITY_ACCEL * physics.gravity * FIXED_DT;

    item.y += item.vy * FIXED_DT;
    if (solidAtPoint(level, item.x, item.y)) {
      if (item.vy > 0) {
        // Landed on the top edge of the solid cell below.
        item.y = Math.floor(item.y) - 1e-4;
      } else {
        // Pressed against the bottom edge of the solid cell above.
        item.y = Math.floor(item.y) + 1 + 1e-4;
      }
      item.vy = 0;
      item.resting = true;
      // The resting side is the surface gravity pulled the item to: it flips
      // with the gravity sign.
      item.restSide = physics.gravity;
    } else {
      item.resting = false;
    }
  }
}

/**
 * Try to collect one loot item. An item is collectible only from its resting
 * side: it must be at rest, the player must be grounded, and the player's
 * surface (the gravity sign) must match the item's resting side. Returns the
 * collected item, or null if nothing was in range.
 */
export function tryCollectLoot(
  physics: PhysicsState,
  loot: LootState,
): LootItem | null {
  if (!physics.player.grounded) return null;
  for (let i = 0; i < loot.items.length; i += 1) {
    const item = loot.items[i];
    if (!item.resting) continue;
    // Collectible only from the resting side: the player's surface must be
    // the same surface the item settled on.
    if (item.restSide !== physics.gravity) continue;
    const dx = item.x - physics.player.x;
    const dy = item.y - physics.player.y;
    if (dx * dx + dy * dy <= LOOT_PICKUP_RADIUS * LOOT_PICKUP_RADIUS) {
      loot.items.splice(i, 1);
      loot.collected += 1;
      return item;
    }
  }
  return null;
}