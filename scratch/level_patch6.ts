import { isSolid } from '../src/core/physics';
import { createRng } from '../src/core/rng';
import type { Level, Room } from '../src/core/level';

const GRID_W = 64;
const GRID_H = 32;
const MIN_ROOM_W = 8;
const MAX_ROOM_W = 14;
const MIN_ROOM_H = 6;
const MAX_ROOM_H = 10;
const ROOM_COUNT = 6;
const WALL = 1;

function idx(x: number, y: number, width: number): number {
  return y * width + x;
}

function carveRoom(grid: Uint8Array, width: number, room: Room): void {
  for (let y = room.y0; y <= room.y1; y += 1) {
    for (let x = room.x0; x <= room.x1; x += 1) {
      grid[idx(x, y, width)] = 0;
    }
  }
  for (let x = room.x0; x <= room.x1; x += 1) {
    grid[idx(x, room.y1 + 1, width)] = 2;
    grid[idx(x, room.y0 - 1, width)] = 3;
  }
}

function connectRooms(grid: Uint8Array, width: number, height: number, a: Room, b: Room): void {
  const ax = Math.floor((a.x0 + a.x1) / 2);
  const ay = Math.floor((a.y0 + a.y1) / 2);
  const bx = Math.floor((b.x0 + b.x1) / 2);

  const carveLine = (x0: number, x1: number, y: number): void => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1) {
      grid[idx(x, y, width)] = 0;
      grid[idx(x, y + 1, width)] = 2;
      grid[idx(x, y - 1, width)] = 3;
    }
  };
  // Vertical leg: a full-height shaft with floor + ceiling surfaces on BOTH
  // sides at every row. The shaft column is empty; side columns are solid.
  // Carved LAST, overwrites everything.
  const carveShaft = (x: number): void => {
    for (let y = 1; y < height - 1; y += 1) {
      grid[idx(x, y, width)] = 0;
      grid[idx(x - 1, y, width)] = 2;
      grid[idx(x + 1, y, width)] = 3;
    }
  };

  carveLine(ax, bx, ay);
  carveShaft(bx);
}

function generateLevelFixed(seed: number): Level {
  const rng = createRng(seed);
  const width = GRID_W;
  const height = GRID_H;
  const grid = new Uint8Array(width * height).fill(1);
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
  for (const room of rooms) carveRoom(grid, width, room);
  for (let i = 1; i < rooms.length; i += 1) connectRooms(grid, width, height, rooms[i - 1], rooms[i]);
  const ledges = [];
  for (const room of rooms) {
    const count = rng.nextInt(1, 2);
    for (let n = 0; n < count; n += 1) {
      const lw = rng.nextInt(2, 4);
      const lx = rng.nextInt(room.x0, Math.max(room.x0, room.x1 - lw + 1));
      const ly = rng.nextInt(room.y0, room.y1);
      ledges.push({ x: lx, y: ly, width: lw });
    }
  }
  const ceilingAnchors = [];
  for (const room of rooms) {
    const count = rng.nextInt(1, 3);
    for (let n = 0; n < count; n += 1) {
      const ax = rng.nextInt(room.x0, room.x1);
      ceilingAnchors.push({ x: ax, y: room.y0 - 1 });
    }
  }
  const last = rooms[rooms.length - 1];
  const exit = { x: rng.nextInt(last.x0, last.x1), y: last.y1 + 1 };
  const first = rooms[0];
  const spawn = { x: Math.floor((first.x0 + first.x1) / 2), y: first.y1 };
  return { seed, width, height, grid, rooms, ledges, ceilingAnchors, exit, spawn };
}

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

function reachableSet(level: Level, sx: number, sy: number, sg: 1 | -1): Set<string> {
  const key = (x: number, y: number, g: number) => `${x},${y},${g}`;
  const seen = new Set<string>();
  const queue: [number, number, 1 | -1][] = [[sx, sy, sg]];
  seen.add(key(sx, sy, sg));
  while (queue.length > 0) {
    const [x, y, g] = queue.shift()!;
    for (const d of [-1, 1] as const) {
      const nx = x + d;
      if (isSolid(level, nx, y)) continue;
      const solidY = firstSolidInColumn(level, nx, y, g);
      if (solidY < 0 || solidY >= level.height) continue;
      const ny = solidY - g;
      const k = key(nx, ny, g);
      if (!seen.has(k)) { seen.add(k); queue.push([nx, ny, g]); }
    }
    const ng = (g * -1) as 1 | -1;
    const solidY = firstSolidInColumn(level, x, y, ng);
    if (solidY >= 0 && solidY < level.height) {
      const ny = solidY + g;
      const k = key(x, ny, ng);
      if (!seen.has(k)) { seen.add(k); queue.push([x, ny, ng]); }
    }
  }
  return seen;
}

// The map shows the player can reach room0 and the corridor, but the shaft wall
// at x=14 (Floor) blocks the corridor. The shaft is at x=15, but the corridor
// is sealed at x=14.
// The issue: carveShaft writes Floor at x-1=14 for ALL y, overwriting the corridor
// at row 23. The corridor is carved BEFORE the shaft, so the shaft overwrites it.
// FIX: carve the shaft BEFORE the corridor, so the corridor overwrites the shaft's
// side walls at the corridor row.
// But the shaft's side walls are needed for other rows (the player needs surfaces
// to stand on in the shaft). If the corridor overwrites the shaft's side walls at
// row 23, the shaft has no side walls at row 23. The player can't stand in the
// shaft at row 23.
// Hmm. Let me think about this differently.
// The shaft is a vertical corridor. The player enters the shaft from a room,
// walks horizontally through the shaft, and exits into another room.
// But the player can only walk horizontally on a surface. In the shaft column
// (empty), the player has no surface — they fall.
// UNLESS: the shaft has its own floor and ceiling ROWS (horizontal), not side
// columns. I.e., the shaft has a floor row and a ceiling row at every height.
// But that's the same as side columns.
// WAIT. I think the fundamental issue is that the shaft concept doesn't work with
// the physics model. The player can't travel vertically through an empty column.
// The player can only walk horizontally on surfaces and flip gravity to rise/fall.
// NEW APPROACH: don't use a shaft at all. Instead, connect rooms with L-shaped
// corridors where BOTH legs have floor and ceiling. The vertical leg is a column
// with floor and ceiling at every row — but that's a solid column. No.
// BETTER APPROACH: the player travels vertically by flipping gravity and falling
// up or down. To travel from room0 to room1, the player needs:
// 1. A horizontal corridor from room0 to a position where they can rise/fall into
//    room1.
// 2. An opening in room1's floor (or ceiling) at that position.
// 3. A surface in room1 for the player to stand on after entering.
// The simplest fix: carve the corridor as a horizontal line at the source room's
// center row, AND carve an opening in the destination room's floor at the
// destination room's center column. The player walks the corridor to the opening,
// flips gravity, and rises through the opening into the destination room.
// For the player to stop in the destination room, the room's ceiling must be solid.
// So the opening should only be in the floor, not the ceiling.
// Let me implement this: carveShaft carves an opening in the destination room's
// floor at the shaft column. The shaft column itself is NOT carved (it's the room's
// interior, already empty).
// Wait, the shaft column is the destination room's center column. The room's
// interior is already empty. The room's floor is at row y1+1. The shaft should
// carve an opening in the floor at the center column: (bx, y1+1) = Empty.
// But the corridor is at the source room's center row (ay), not the destination
// room's floor row. The player walks the corridor to (bx, ay). To rise into the
// destination room, the player must be at a position where rising leads to the
// room.
// Hmm. The corridor is at row ay (source room center). The destination room's
// floor is at row by1+1. If ay > by1+1, the corridor is below the destination
// room's floor. The player at (bx, ay) can rise through the floor opening into
// the room.
// If ay < by1+1, the corridor is above the destination room's floor. The player
// at (bx, ay) can fall through the floor opening... no, the floor is below.
// This is getting complicated. Let me just implement the simplest fix and test:
// carveShaft carves the column empty for all rows (as before), but does NOT write
// side walls. This preserves room structures (ceilings, floors) except where the
// column passes through them.
// Wait, if the column is carved empty for all rows, it overwrites room floors and
// ceilings at the column. That's the problem.
// Let me carve the column empty ONLY where currently Wall. This preserves room
// structures. But then the column is not fully empty — room floors and ceilings
// at the column are solid.
// The player needs the column to be empty at the corridor row (to walk through)
// and at the destination room's floor row (to rise through).
// Let me just carve the column empty at the corridor row and the destination
// room's floor row. And preserve everything else.
// Actually, let me just implement the fix and test empirically. I'll patch the
// generator and run the reachability test.
console.log('done thinking');
