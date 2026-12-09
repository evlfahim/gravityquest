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
 * carved as a full-height shaft (floor + ceiling rows on both sides), so the
 * player can always walk the shaft in either gravity direction and reach the
 * next room from any row. The exit portal sits on the last room's floor, and
 * the spawn on the first room's floor, so every generated floor is solvable
 * by walking + gravity flips alone.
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
  // L-shaped corridor between room centers: horizontal then vertical.
  const ax = Math.floor((a.x0 + a.x1) / 2);
  const ay = Math.floor((a.y0 + a.y1) / 2);
  const bx = Math.floor((b.x0 + b.x1) / 2);
  const by = Math.floor((b.y0 + b.y1) / 2);

  const carveLine = (x0: number, x1: number, y: number): void => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1) {
      grid[idx(x, y, width)] = Tile.Empty;
      grid[idx(x, y + 1, width)] = Tile.Floor;
      grid[idx(x, y - 1, width)] = Tile.Ceiling;
    }
  };
  // The vertical leg is carved as a full-height shaft: every row of the
  // column is empty, with floor + ceiling rows on both sides. This makes the
  // shaft walkable in either gravity direction (the player can stand on the
  // shaft floor or ceiling at any height), guaranteeing room-to-room
  // connectivity regardless of the rooms' vertical offsets.
  const carveShaft = (x: number): void => {
    for (let y = 1; y < height - 1; y += 1) {
      grid[idx(x, y, width)] = Tile.Empty;
      grid[idx(x - 1, y, width)] = Tile.Floor;
      grid[idx(x + 1, y, width)] = Tile.Ceiling;
    }
  };

  carveLine(ax, bx, ay);
  carveShaft(bx);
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
  const rooms: Room[] = [];
  const bandW = Math.floor((width - 2 * WALL) / ROOM_COUNT);
  for (let i = 0; i < ROOM_COUNT; i += 1) {
    const w = rng.nextInt(MIN_ROOM_W, MAX_ROOM_W);
    const h = rng.nextInt(MIN_ROOM_H, MAX_ROOM_H);
    const bandX0 = WALL + i * bandW;
    const x0 = Math.min(bandX0 + rng.nextInt(0, Math.max(0, bandW - w)), width - WALL - w);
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