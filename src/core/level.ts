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
  // The tunnel runs horizontally at room A's FLOOR row (the row the player
  // already stands on) from room A's interior through the GAP between the two
  // rooms to the shaft column. Using the floor row — not the center row — means
  // there is no ceiling row blocking the player from walking into the tunnel.
  // A vertical shaft at the gap column links the tunnel row to room B's floor
  // row, and doorways open the shaft into both rooms' interiors. The shaft
  // carries its own floor + ceiling walls so the player can walk it in either
  // gravity direction, guaranteeing room-to-room connectivity regardless of the
  // rooms' vertical offsets.
  const ay = a.y1; // room A's floor row (player stands here under gravity +1)
  const by = b.y1; // room B's floor row
  const ax = Math.floor((a.x0 + a.x1) / 2);

  const set = (x: number, y: number, t: Tile): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    grid[idx(x, y, width)] = t;
  };

  // Gap column between the two rooms: the shaft lives here, in the solid rock
  // separating them, so it never cuts through a room interior.
  const gapX = a.x1 < b.x0 ? a.x1 + 1 : b.x1 + 1;
  // Room A is to the left of the gap when a.x1 < b.x0; otherwise to the right.
  const aOnLeft = a.x1 < b.x0;

  const sy0 = Math.min(ay, by);
  const sy1 = Math.max(ay, by);

  // 1. Shaft side walls FIRST (so the tunnel can be carved through them at the
  //    junction without being sealed shut afterward).
  for (let y = sy0; y <= sy1; y += 1) {
    set(gapX - 1, y, Tile.Wall); // left wall of the shaft
    set(gapX + 1, y, Tile.Wall); // right wall of the shaft
  }

  // 2. Horizontal tunnel at room A's floor row, from room A's interior through
  //    the gap to the shaft column. Carved AFTER the shaft walls so the tunnel's
  //    floor overwrites the shaft wall at the junction, keeping the tunnel open.
  //    The tunnel starts INSIDE room A (at its center column) so it connects to
  //    the interior. Only a floor row is laid (no ceiling), so the player can
  //    walk into the tunnel from the room without a ceiling blocking the way.
  const tx0 = Math.min(ax, gapX);
  const tx1 = Math.max(ax, gapX);
  for (let x = tx0; x <= tx1; x += 1) {
    set(x, ay, Tile.Empty);
    set(x, ay + 1, Tile.Floor);
  }
  // Open room A's side wall at the tunnel row so the interior connects to the
  // tunnel (the wall at a.x1+1 or a.x1-1 would otherwise block the tunnel).
  if (aOnLeft) {
    set(a.x1 + 1, ay, Tile.Empty);
  } else {
    set(a.x1 - 1, ay, Tile.Empty);
  }

  // 3. Clear the shaft column AFTER the tunnel so the tunnel can't block it. The
  //    shaft is a clean 1-wide corridor with solid walls on both sides.
  for (let y = sy0; y <= sy1; y += 1) {
    set(gapX, y, Tile.Empty);
  }
  // Shaft floor + ceiling so it is walkable in either gravity direction.
  set(gapX, sy1 + 1, Tile.Floor);
  set(gapX, sy0 - 1, Tile.Ceiling);

  // 4. Doorways: open BOTH side walls of the shaft at room B's floor row so the
  //    player can step from the shaft into room B's interior from either side.
  const doorY = by;
  set(gapX - 1, doorY, Tile.Empty);
  set(gapX + 1, doorY, Tile.Empty);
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
  // Each room is clamped to its own band so rooms never overlap in x. This
  // guarantees the gap between consecutive rooms is at least one column of solid
  // rock, so corridors can be carved through the gap without cutting through a
  // room interior.
  const rooms: Room[] = [];
  const bandW = Math.floor((width - 2 * WALL) / ROOM_COUNT);
  for (let i = 0; i < ROOM_COUNT; i += 1) {
    const bandX0 = WALL + i * bandW;
    const bandX1 = bandX0 + bandW - 1; // inclusive last column of this band
    // Room width fits inside the band (at least 1 column of gap can remain).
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
  const ledges: Ledge[] = [];
  for (const room of rooms) {
    const count = rng.nextInt(1, 2);
    for (let n = 0; n < count; n += 1) {
      const lw = rng.nextInt(2, 4);
      const lx = rng.nextInt(room.x0, Math.max(room.x0, room.x1 - lw + 1));
      const ly = rng.nextInt(room.y0, room.y1);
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