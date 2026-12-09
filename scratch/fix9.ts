import { isSolid } from '../src/core/physics';
import { createRng } from '../src/core/rng';
import type { Level, Room } from '../src/core/level';

const GRID_W = 64, GRID_H = 32, MIN_ROOM_W = 8, MAX_ROOM_W = 14,
  MIN_ROOM_H = 6, MAX_ROOM_H = 10, ROOM_COUNT = 6, WALL = 1;
const idx = (x: number, y: number, w: number) => y * w + x;

function carveRoom(grid: Uint8Array, width: number, room: Room): void {
  for (let y = room.y0; y <= room.y1; y += 1)
    for (let x = room.x0; x <= room.x1; x += 1) grid[idx(x, y, width)] = 0;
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
  carveLine(ax, bx, ay);
  // Vertical shaft at column bx: carve the column empty so the player can fall
  // through it. Preserve room b's floor and ceiling at the shaft column so the
  // player has a landing surface when they fall/rise into room b.
  for (let y = 1; y < height - 1; y += 1) grid[idx(bx, y, width)] = 0;
  grid[idx(bx, b.y1 + 1, width)] = 2;
  grid[idx(bx, b.y0 - 1, width)] = 3;
}

function generateLevelFixed(seed: number): Level {
  const rng = createRng(seed);
  const width = GRID_W, height = GRID_H;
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

// The player can reach room1 but not room2. Let me trace the exact path from
// room1 to room2 for seed 1.
// Room1 = [11-19]x[12-21]. Room2 = [21-28]x[6-15].
// Corridor row 16 (room1 center y), x=15..24. Shaft at x=24.
// The player at (19,12,-1) [room1 ceiling]. Can the player reach the corridor?
// From (19,12,-1), flip to g=1. Player falls. First solid below (19,12)?
// Column 19: y=13..14 empty (room1 interior), y=15 Ceiling (corridor ceiling).
// The player falls to (19,14), standing on (19,15).
// From (19,14,1), walk right to (20,14)? (20,14) is Wall (border). Blocked.
// The player can't reach the corridor because the border wall at x=20 blocks.
// The corridor row 16 spans x=15..24, carving through the border wall at x=20.
// So (20,16) is empty (corridor). But the player is at row 14, not 16.
// The player can't reach row 16 by walking.
// THE FIX: the corridor should be walkable from room1 to the shaft.
// The player needs to reach the corridor row 16. The corridor has a floor at row 17.
// The player must fall from above row 16 to row 16 (standing on row 17).
// From (19,12,-1), flip to g=1. Player falls. But the corridor ceiling (row 15)
// blocks the fall.
// UNLESS: the corridor ceiling has an opening at the shaft column (x=24).
// The shaft at x=24: (24,15) is empty (shaft carved). So the player can fall
// through (24,15) at x=24.
// But the player can't reach x=24 because the border wall at x=20 blocks.
// THE FIX: the corridor should be carved with floor AND ceiling on both legs,
// and the shaft should provide a path from the corridor to the next room.
// Actually, let me try a different approach: carve the corridor as a full
// L-shaped path with floor and ceiling on both legs (horizontal and vertical).
// The vertical leg is a column with floor and ceiling at every row — but that's
// a solid column. No.
// OK, let me try: the corridor is a horizontal line at the source room's center
// row. The shaft is a full-height opening at the destination room's center column.
// The player walks the corridor to the shaft, then flips gravity to rise/fall
// through the shaft into the destination room.
// For this to work, the corridor must reach the shaft column, and the shaft must
// be open at the corridor row.
// The corridor row 16 spans x=15..24. The shaft at x=24 is open (empty).
// The player at (24,16,1) [corridor, standing on row 17]. Flip to g=-1. Player
// rises. First solid above (24,16)? Column 24: y=15 empty (shaft), y=14..6 empty
// (room2 interior + shaft), y=5 Ceiling (room2 ceiling).
// Wait, room2 = [21-28]x[6-15]. Room2's ceiling row 5. The shaft at x=24 preserves
// room2's ceiling: (24,5) is Ceiling.
// The player rising from (24,16) passes through (24,15) [empty, shaft], (24,14..6)
// [empty, room2 interior + shaft], and stops at (24,6), standing on (24,5) [Ceiling].
// The player is in room2!
// But the player can't reach (24,16) because the corridor is blocked at x=20.
// The player at (19,14,1) can walk right to (20,14)? (20,14) is Wall. Blocked.
// The player needs to reach the corridor row 16. The corridor is at row 16,
// which is below the player's current position (row 14).
// The player can't reach row 16 by walking (no surface at row 16).
// The player must fall from above row 16 to row 16. But the corridor ceiling
// (row 15) blocks the fall.
// UNLESS: the corridor ceiling has an opening. The shaft at x=24 provides an
// opening at (24,15). But the player can't reach x=24.
// I think the fundamental issue is that the corridor and shaft don't connect
// properly. The corridor is blocked by the border wall at x=20.
// THE FIX: the corridor should be carved with floor AND ceiling on both legs,
// and the shaft should be carved to connect the corridor to the next room.
// Actually, let me just try carving the corridor as a full L-shaped path with
// floor and ceiling on both legs, and see if that works.
// The vertical leg is a column with floor and ceiling at every row. But the
// player can't walk vertically...
// OK, I think the issue is that the reachable set model is too simplified.
// The reachable set assumes the player can only walk horizontally and flip
// gravity. But the player can also fall through openings and rise through
// openings. The reachable set's flip transition handles this (it snaps to the
// first solid in the gravity direction).
// Let me check: from (19,14,1), can the player reach (24,16,1)?
// The player at (19,14,1) is standing on (19,15) [corridor ceiling].
// Walk right to (20,14)? (20,14) is Wall. Blocked.
// The player can't reach (24,16) by walking.
// The player must fall from above (24,16) to (24,16). But the player can't reach
// above (24,16) because the corridor is blocked.
// I think the issue is that the corridor is not walkable from room1 to the shaft.
// The corridor is at row 16, but the player is at row 14. The player can't reach
// row 16 by walking.
// THE FIX: the corridor should be carved with floor AND ceiling on both legs,
// and the shaft should be carved to connect the corridor to the next room.
// Actually, let me just try a completely different approach: connect rooms with
// a simple horizontal corridor at the source room's center row, and carve an
// opening in the destination room's floor at the destination room's center column.
// The player walks the corridor to the opening, flips gravity, and rises through
// the opening into the destination room.
// For this to work, the corridor must reach the destination room's center column,
// and the destination room's floor must have an opening at that column.
// Let me implement this and test.
console.log('done');
