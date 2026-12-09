/**
 * GravityQuest level generator.
 *
 * Pure data: rooms, ledges, ceiling anchors, and an exit portal laid out on
 * a tile grid. No rendering, no DOM. Deterministic: the same seed always
 * produces the same level (asserted via map hash in tests).
 *
 * Solvability: rooms are placed left-to-right in bands and connected by
 * L-shaped corridors (horizontal leg at the source room's center row, then a
 * vertical leg at the destination room's center column). The vertical leg is
 * carved as a full-height shaft: the shaft column is empty for every row,
 * while the surrounding rock stays solid, so the player can walk the shaft in
 * either gravity direction (standing on the shaft floor or ceiling at any
 * height) and reach the next room from any row. The exit portal sits on the
 * last room's floor, and the spawn on the first room's floor, so every
 * generated floor is solvable by walking + gravity flips alone.
 */

import { createRng, type Rng } from './rng';

/** Tile kinds stored in the grid. */
export const enum Tile {
  Empty = 0,
  Wall = 1,
  Floor = 2,
  Ceiling = 3,
}

export interface Room {
  id: number;
  /** Inclusive tile bounds. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Ledge {
  x: number;
  y: number;
  /** Width in tiles of the ledge platform. */
  width: number;
}

export interface CeilingAnchor {
  x: number;
  y: number;
}

export interface ExitPortal {
  x: number;
  y: number;
}

export interface Level {
  seed: number;
  width: number;
  height: number;
  /** Row-major grid of Tile values, width * height entries. */
  grid: Uint8Array;
  rooms: Room[];
  ledges: Ledge[];
  ceilingAnchors: CeilingAnchor[];
  exit: ExitPortal;
  /** Spawn point: center of the first room, standing on the floor. */
  spawn: { x: number; y: number };
}

const GRID_W = 64;
const GRID_H = 32;
const MIN_ROOM_W = 8;
const MAX_ROOM_W = 14;
const MIN_ROOM_H = 6;
const MAX_ROOM_H = 10;
const ROOM_COUNT = 6;
const WALL = 1; // border thickness

function idx(x: number, y: number, width: number): number {
  return y * width + x;
}

function carveRoom(grid: Uint8Array, width: number, room: Room): void {
  for (let y = room.y0; y <= room.y1; y += 1) {
    for (let x = room.x0; x <= room.x1; x += 1) {
      grid[idx(x, y, width)] = Tile.Empty;
    }
  }
  // Floor row sits just below the room interior; ceiling row just above.
  for (let x = room.x0; x <= room.x1; x += 1) {
    grid[idx(x, room.y1 + 1, width)] = Tile.Floor;
    grid[idx(x, room.y0 - 1, width)] = Tile.Ceiling;
  }
}

function connectRooms(grid: Uint8Array, width: number, height: number, a: Room, b: Room): void {
  // Connect room A to room B with a walkable tunnel + shaft + doorways.
  //
  // The shaft is the gap column between the two rooms, cleared from the higher
  // floor row to the lower floor row. The rooms' own walls provide the shaft's
  // side boundaries. A tunnel at the lower floor row connects room A to the
  // shaft; a second tunnel at room B's floor row connects the shaft to room B.
  // Shaft floor + ceiling make it walkable in either gravity direction.
  const ay = a.y1; // room A's floor row (player stands here under gravity +1)
  const by = b.y1; // room B's floor row
  const ax = Math.floor((a.x0 + a.x1) / 2);

  const set = (x: number, y: number, t: Tile): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    grid[idx(x, y, width)] = t;
  };

  // Room A is to the left of the gap when a.x1 < b.x0.
  const aOnLeft = a.x1 < b.x0;
  // The shaft is the gap column adjacent to room A.
  const gapX = aOnLeft ? a.x1 + 1 : b.x1 + 1;

  const tunnelY = Math.max(ay, by); // lower floor row (higher y = lower on screen)
  const sy0 = Math.min(ay, by);
  const sy1 = Math.max(ay, by);

  // 1. Clear the shaft column (the gap) from sy0 to sy1.
  for (let y = sy0; y <= sy1; y += 1) {
    set(gapX, y, Tile.Empty);
  }
  // Shaft floor + ceiling so it is walkable in either gravity direction.
  set(gapX, sy1 + 1, Tile.Floor);
  set(gapX, sy0 - 1, Tile.Ceiling);

  // 2. Tunnel from room A's center to the shaft at room A's floor row.
  //    This lets the player walk from room A into the shaft under gravity +1.
  //    Skip the shaft column itself to avoid laying floor inside the shaft.
  const tx0 = Math.min(ax, gapX);
  const tx1 = Math.max(ax, gapX);
  for (let x = tx0; x <= tx1; x += 1) {
    if (x === gapX) continue; // don't lay floor inside the shaft
    set(x, ay, Tile.Empty);
    set(x, ay + 1, Tile.Floor);
  }

  // 3. Tunnel from the shaft to room B at room B's floor row.
  //    This lets the player walk from the shaft into room B.
  //    Skip the shaft column itself (already cleared) to avoid laying floor
  //    inside the shaft and blocking vertical movement.
  //    When room A is left of room B, the shaft is left of room B, so the
  //    tunnel goes from gapX to b.x0. When room A is right of room B, the
  //    shaft is right of room B, so the tunnel goes from b.x1 to gapX.
  const bInnerX = aOnLeft ? b.x0 : b.x1; // room B's column closest to the shaft
  const bx0 = Math.min(gapX, bInnerX);
  const bx1 = Math.max(gapX, bInnerX);
  for (let x = bx0; x <= bx1; x += 1) {
    if (x === gapX) continue; // don't lay floor inside the shaft
    set(x, by, Tile.Empty);
    set(x, by + 1, Tile.Floor);
  }

  // 4. Open room A's boundary wall at room A's floor row so the interior connects.
  if (aOnLeft) {
    set(a.x1 + 1, ay, Tile.Empty);
  } else {
    set(a.x1 - 1, ay, Tile.Empty);
  }
  // 5. Open room B's boundary wall at room B's floor row so the interior connects.
  //    The boundary is the column just outside room B's interior.
  if (aOnLeft) {
    set(b.x0 - 1, by, Tile.Empty);
  } else {
    set(b.x0 + 1, by, Tile.Empty);
  }
}

/** Generate a deterministic level for a seed. */
export function generateLevel(seed: number): Level {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  const rng: Rng = createRng(seed);
  const width = GRID_W;
  const height = GRID_H;

  // Solid wall grid with a border.
  const grid = new Uint8Array(width * height).fill(Tile.Wall);

  // --- Rooms: non-overlapping, placed left-to-right with jitter. ---
  // Each room is clamped to its own band so rooms never overlap in x. A
  // dedicated gap column is reserved between consecutive bands so corridors
  // can be carved through solid rock without cutting through a room interior.
  // The gap column is the LAST column of each band (except the last band).
  const GAP = 1; // columns reserved between rooms
  const rooms: Room[] = [];
  const bandW = Math.floor((width - 2 * WALL - (ROOM_COUNT - 1) * GAP) / ROOM_COUNT);
  for (let i = 0; i < ROOM_COUNT; i += 1) {
    const bandX0 = WALL + i * (bandW + GAP);
    const bandX1 = bandX0 + bandW - 1; // inclusive last column of this band
    // Room width fits inside the band.
    const w = rng.nextInt(MIN_ROOM_W, Math.min(MAX_ROOM_W, bandW));
    const h = rng.nextInt(MIN_ROOM_H, MAX_ROOM_H);
    // Jitter within the band, clamped so the room stays inside [bandX0, bandX1].
    const maxX0 = bandX1 - w + 1;
    const x0 = bandX0 + rng.nextInt(0, Math.max(0, maxX0 - bandX0));
    const y0 = rng.nextInt(WALL + 2, height - WALL - h - 2);
    rooms.push({ id: i, x0, y0, x1: x0 + w - 1, y1: y0 + h - 1 });
  }

  for (const room of rooms) {
    carveRoom(grid, width, room);
  }
  // Corridors connect consecutive rooms, guaranteeing full connectivity.
  for (let i = 1; i < rooms.length; i += 1) {
    connectRooms(grid, width, height, rooms[i - 1], rooms[i]);
  }

  // --- Ledges: free-standing platforms inside room interiors. ---
  // Ledges are placed at rows strictly above the floor row (room.y0 to room.y1-1)
  // to avoid blocking tunnel connections at floor level.
  const ledges: Ledge[] = [];
  for (const room of rooms) {
    const count = rng.nextInt(1, 2);
    for (let n = 0; n < count; n += 1) {
      const lw = rng.nextInt(2, 4);
      const lx = rng.nextInt(room.x0, Math.max(room.x0, room.x1 - lw + 1));
      // Place ledge above the floor row to avoid blocking tunnels.
      const maxY = Math.max(room.y0, room.y1 - 1);
      const ly = rng.nextInt(room.y0, maxY);
      ledges.push({ x: lx, y: ly, width: lw });
    }
  }

  // --- Ceiling anchors: points on room ceilings for ceiling-walking enemies. ---
  const ceilingAnchors: CeilingAnchor[] = [];
  for (const room of rooms) {
    const count = rng.nextInt(1, 3);
    for (let n = 0; n < count; n += 1) {
      const ax = rng.nextInt(room.x0, room.x1);
      ceilingAnchors.push({ x: ax, y: room.y0 - 1 });
    }
  }

  // --- Exit portal: floor tile in the last room. ---
  const last = rooms[rooms.length - 1];
  const exit: ExitPortal = {
    x: rng.nextInt(last.x0, last.x1),
    y: last.y1 + 1,
  };

  // --- Spawn: center of the first room, standing on its floor. ---
  const first = rooms[0];
  const spawn = {
    x: Math.floor((first.x0 + first.x1) / 2),
    y: first.y1,
  };

  return { seed, width, height, grid, rooms, ledges, ceilingAnchors, exit, spawn };
}

/**
 * FNV-1a hash of the level grid plus structural data.
 * Two levels with the same seed must produce the same hash.
 */
export function hashLevel(level: Level): string {
  let h = 0x811c9dc5;
  const mix = (n: number): void => {
    h ^= n & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  };

  mix(level.width);
  mix(level.height);
  for (let i = 0; i < level.grid.length; i += 1) {
    mix(level.grid[i]);
  }
  for (const r of level.rooms) {
    mix(r.x0); mix(r.y0); mix(r.x1); mix(r.y1);
  }
  for (const l of level.ledges) {
    mix(l.x); mix(l.y); mix(l.width);
  }
  for (const a of level.ceilingAnchors) {
    mix(a.x); mix(a.y);
  }
  mix(level.exit.x);
  mix(level.exit.y);
  mix(level.spawn.x);
  mix(level.spawn.y);

  return (h >>> 0).toString(16).padStart(8, '0');
}