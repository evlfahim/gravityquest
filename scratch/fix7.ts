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

// The player can reach room1 but not room2. The issue is the corridor room1->room2.
// Room1 = [11-19]x[12-21]. Room2 = [21-28]x[6-15].
// Corridor row 16 (room1 center y), x=15..24. Shaft at x=24.
// The player at (19,12,-1) [room1 ceiling]. Can the player reach the corridor?
// The corridor row 16 has floor row 17 and ceiling row 15.
// The player must fall from above row 16 to row 16 (standing on row 17).
// From (19,12,-1), flip to g=1. Player falls. First solid below (19,12)?
// Column 19: y=13..14 empty (room1 interior), y=15 Ceiling (corridor ceiling).
// The player falls to (19,14), standing on (19,15).
// From (19,14,1), walk right to (20,14)? (20,14) is Wall (border). Blocked.
// The player can't reach the corridor because the corridor is blocked at x=20.
// The corridor row 16 spans x=15..24, but the player is at row 14.
// The player needs to reach row 16. But the corridor ceiling (row 15) blocks the
// fall.
// UNLESS: the corridor ceiling has an opening at the shaft column (x=24).
// The shaft at x=24: fix1 carves the column empty and preserves room2's floor
// and ceiling. But the corridor ceiling (row 15) at x=24 is overwritten by the
// shaft (empty). So (24,15) is empty.
// The player at (24,14,1) can fall through (24,15) [empty] to (24,16) [corridor].
// But the player can't reach (24,14) because the corridor is blocked at x=20.
// The player needs to reach the shaft column x=24. But the corridor is blocked
// at x=20 (border wall between room1 and room2).
// Room1 x1=19, room2 x0=21. The gap x=20 is border wall.
// The corridor row 16 spans x=15..24, carving through the border wall at x=20.
// So (20,16) is empty (corridor). But the player is at row 14, not 16.
// The player can't reach row 16 by walking.
// THE FIX: the corridor should connect to the shaft column, and the shaft should
// provide a path from the corridor to the next room.
// Actually, the issue is that the player can't reach the corridor row 16 from
// room1. The player is at row 12 (ceiling) or row 21 (floor). The corridor is at
// row 16. The player can't reach row 16 by walking or flipping.
// UNLESS: the player can fall from the ceiling (row 12) through the room's
// interior to the corridor (row 16). But the room's floor (row 22) blocks the
// fall.
// Wait, the player at (19,12,-1) flips to g=1 and falls. The player falls through
// the room's interior (rows 13..21) and hits the room's floor (row 22). The
// player stops at (19,21), standing on (19,22).
// But the corridor row 16 is at y=16, which is between the ceiling (row 12) and
// the floor (row 21). The player falls past row 16 without stopping.
// UNLESS: the corridor has a floor at row 17. The player falling from row 12
// hits the corridor floor (row 17) and stops at (19,16).
// But the corridor floor row 17 spans x=15..24. At x=19, (19,17) is Floor.
// So the player falling from (19,12) hits (19,17) and stops at (19,16).
// Wait, but the corridor ceiling row 15 is at y=15. The player falling from
// (19,12) hits (19,15) [Ceiling] and stops at (19,14).
// The corridor ceiling blocks the fall.
// UNLESS: the corridor ceiling has an opening at the shaft column.
// The shaft at x=24: (24,15) is empty (shaft carved). So the player can fall
// through (24,15) at x=24.
// But the player can't reach x=24 because the corridor is blocked at x=20.
// THE FIX: the corridor should be walkable from room1 to the shaft.
// The player at (19,14,1) [between room1 and corridor] can walk right to (20,14)?
// (20,14) is Wall (border). Blocked.
// The player needs to reach the corridor row 16. The corridor is at row 16,
// which is below the player's current position (row 14).
// The player can't reach row 16 by walking (no surface at row 16).
// The player must fall from above row 16 to row 16. But the corridor ceiling
// (row 15) blocks the fall.
// UNLESS: the corridor ceiling has an opening. The shaft at x=24 provides an
// opening at (24,15). But the player can't reach x=24.
// I think the fundamental issue is that the corridor and shaft don't connect
// properly. Let me try a different approach: carve the corridor as a full
// L-shaped path with floor and ceiling on both legs, and carve the shaft as a
// full-height opening with floor and ceiling on both sides.
// Actually, let me just try carving the corridor with floor AND ceiling on both
// legs (horizontal and vertical), so the player can walk the vertical leg.
// But the player can't walk vertically...
// OK, let me try a completely different approach: connect rooms with a simple
// horizontal corridor at the source room's center row, and carve an opening in
// the destination room's floor at the destination room's center column. The
// player walks the corridor to the opening, flips gravity, and rises through
// the opening into the destination room.
// For this to work, the corridor must reach the destination room's center column,
// and the destination room's floor must have an opening at that column.
// Let me implement this.
console.log('trying new approach');
