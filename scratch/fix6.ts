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

// (12,12,-1) IS reachable. So the player CAN reach room1. But the exit is still
// unreachable. Let me check which rooms are reachable.
const lv = generateLevelFixed(1);
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
for (const r of lv.rooms) {
  let count = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (seen.has(`${x},${y},1`) || seen.has(`${x},${y},-1`)) count += 1;
    }
  }
  console.log(` room ${r.id}: ${count} reachable cells`);
}
// Room1 is reachable. Can the player reach room2?
// Room1 = [11-19]x[12-21]. Room2 = [21-28]x[6-15].
// Corridor room1->room2: row 16 (room1 center y), x=15..24. Shaft at x=24.
// The player at (12,12,-1) [room1 ceiling]. Can the player reach the corridor?
// From (12,12,-1), walk right to (13,12)? (13,12) is empty (room1 interior).
// Grounded: (13,11) is Ceiling (room1 ceiling). Yes.
// Walk to (19,12)? Room1 x1=19. (19,12) is empty (room1 interior).
// Grounded: (19,11) is Ceiling (room1 ceiling). Yes.
// Walk to (20,12)? (20,12) is Wall (border). Blocked.
// So the player can walk to (19,12,-1) but not (20,12).
// The corridor row 16 is at y=16, not y=12. The player can't reach row 16 by
// walking on the ceiling.
// From (12,12,-1), flip to g=1. Player falls. First solid below (12,12)?
// Column 12: y=13..21 empty (room1 interior), y=22 Floor (room1 floor).
// Wait, room1 floor row 22 spans x=11..19. (12,22) is Floor. But the corridor
// carveLine(6,15,23) set row 22 to Ceiling for x=6..15. So (12,22) is Ceiling.
// Both are solid. The player falls to (12,21), standing on (12,22).
// From (12,21,1), the player is in room1 (floor). Walk right to (19,21,1).
// Then the player needs to reach the corridor row 16.
// The corridor row 16 spans x=15..24. The player at (19,21,1) can walk to (19,16)?
// No — the player is a point mass. To reach row 16, the player must flip gravity.
// From (19,21,1), flip to g=-1. Player rises. First solid above (19,21)?
// Column 19: y=20..12 empty (room1 interior), y=11 Ceiling (room1 ceiling).
// The player rises to (19,12), standing on (19,11).
// The player can't reach row 16 by rising.
// The corridor row 16 has its own floor (row 17) and ceiling (row 15).
// The player must fall from above row 16 to row 16 (standing on row 17).
// From (19,12,-1), flip to g=1. Player falls. First solid below (19,12)?
// Column 19: y=13..15 empty (room1 interior + corridor ceiling row 15),
// y=16 empty (corridor), y=17 Floor (corridor floor).
// Wait, (19,15) is Ceiling (corridor ceiling). Solid. The player falls to (19,14),
// standing on (19,15).
// From (19,14,1), the player is between room1 and the corridor.
// Walk right to (20,14)? (20,14) is Wall (border). Blocked.
// Hmm. The corridor row 16 spans x=15..24, but the player is at row 14.
// The player can't reach row 16 by walking.
// The player needs to fall from above row 16 to row 16. But the corridor ceiling
// (row 15) blocks the fall.
// UNLESS: the corridor ceiling has an opening at the shaft column.
// The shaft at x=24: fix1 carves the column empty and preserves room2's floor
// and ceiling. But the corridor ceiling (row 15) at x=24 is overwritten by the
// shaft (empty). So (24,15) is empty.
// The player at (24,14,1) can fall through (24,15) [empty] to (24,16) [corridor].
// But the player can't reach (24,14) because the corridor is blocked at x=20.
// This is getting too complicated. Let me just run the full test with fix1 and
// see how many seeds are reachable.
let okCount = 0;
const N = 40;
for (let seed = 1; seed <= N; seed += 1) {
  const lv = generateLevelFixed(seed);
  const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
  let ok = false;
  for (const dx of [-1, 0, 1]) {
    if (seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},1`) || seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},-1`)) ok = true;
  }
  if (ok) okCount += 1;
}
console.log(`reachable: ${okCount}/${N}`);
