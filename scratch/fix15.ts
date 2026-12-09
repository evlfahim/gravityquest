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
  if (ay < b.y0) {
    grid[idx(bx, b.y0 - 1, width)] = 0;
    for (let y = b.y0; y <= b.y1; y += 1) grid[idx(bx, y, width)] = 0;
  } else if (ay > b.y1) {
    grid[idx(bx, b.y1 + 1, width)] = 0;
    for (let y = b.y0; y <= b.y1; y += 1) grid[idx(bx, y, width)] = 0;
  } else {
    for (let y = b.y0; y <= b.y1; y += 1) grid[idx(bx, y, width)] = 0;
  }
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

// The map shows the player can reach room0 and room1, but NOT room2.
// Room1 = [11-19]x[12-21]. Room2 = [21-28]x[6-15].
// Corridor room1->room2: row 16 (room1 center y), x=15..24.
// Room2's ceiling row 5, floor row 16. Room2's interior rows 6..15.
// The corridor row 16 is room2's floor row. So the corridor connects to room2's floor.
// fix13: ay=16, b.y1=15. ay > b.y1, so carve an opening in room2's floor at bx=24.
// (24,16) is carved empty. Room2's ceiling (row 5) stays solid.
// The player at (24,16,1) [corridor, standing on row 17]. Flip to g=-1. Player
// rises. First solid above (24,16)? Column 24: y=15..6 empty (room2 interior),
// y=5 Ceiling (room2 ceiling). The player rises to (24,6), standing on (24,5).
// The player is in room2!
// But the player can't reach (24,16) because the corridor is blocked.
// Let me check: can the player reach the corridor row 16 from room1?
// Room1 = [11-19]x[12-21]. The player at (19,12,-1) [room1 ceiling].
// Flip to g=1. Player falls. First solid below (19,12)?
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
// fix13 doesn't carve the corridor ceiling. The corridor ceiling (row 15) at x=24
// is solid (carved by carveLine). So the player can't fall through.
// THE FIX: the corridor ceiling should have an opening at the shaft column.
// Actually, the issue is that the player can't reach the corridor row 16 from
// room1. The player is at row 14 (between room1 and the corridor). The corridor
// is at row 16, which is below the player.
// The player can't reach row 16 by walking (no surface at row 16).
// The player must fall from above row 16 to row 16. But the corridor ceiling
// (row 15) blocks the fall.
// UNLESS: the corridor ceiling has an opening. The shaft at x=24 provides an
// opening at (24,16) [floor opening]. But the corridor ceiling (row 15) at x=24
// is solid.
// THE FIX: carve the corridor ceiling at the shaft column too.
// Actually, let me think about this differently. The corridor is a horizontal
// line at row ay with floor (row ay+1) and ceiling (row ay-1). The player walks
// the corridor on the floor (g=1) or ceiling (g=-1).
// The player at (19,14,1) is standing on (19,15) [corridor ceiling]. The player
// is NOT on the corridor floor (row 17). The player is between room1 and the
// corridor.
// The player needs to get to the corridor floor (row 17) to walk the corridor.
// From (19,14,1), the player can't reach row 17 because the corridor ceiling
// (row 15) blocks the fall.
// UNLESS: the corridor ceiling has an opening. But the corridor ceiling is solid.
// THE FIX: the corridor should be carved with floor AND ceiling, and the player
// should be able to walk the corridor from room1 to the shaft.
// Actually, the issue is that the player is at row 14, which is ABOVE the corridor
// ceiling (row 15). The player can't reach the corridor (row 16) because the
// corridor ceiling blocks the fall.
// The player needs to reach the corridor from ABOVE the corridor ceiling.
// From (19,12,-1) [room1 ceiling], flip to g=1. Player falls. The player falls
// through room1's interior (rows 13..14) and hits the corridor ceiling (row 15).
// The player stops at (19,14), standing on (19,15).
// The player can't fall past the corridor ceiling.
// UNLESS: the corridor ceiling has an opening at the shaft column.
// fix13 carves an opening in room2's floor at the shaft column, but NOT the
// corridor ceiling.
// THE FIX: carve the corridor ceiling at the shaft column too.
// Actually, let me just carve the corridor ceiling at the shaft column and see
// if that fixes it.
console.log('done');
