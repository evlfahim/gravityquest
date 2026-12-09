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

// The corridor row 23 is empty from x=6 to x=15. The shaft column x=15 is empty.
// But the player can't reach the corridor from room0. Let me check why.
// Room0 = [1-12]x[20-27]. Player spawns at (6,27) g=1.
// The player walks to (12,27). Flip to g=-1: player rises.
// First solid above (12,27)? Column 12: y=26..20 empty (room0), y=19 Ceiling
// (room0 ceiling). But room1 = [11-19]x[12-21]. Room1's interior rows 12..21
// overwrites room0's ceiling at x=11..12. So (12,19) is empty (room1 interior).
// Wait, room1's interior is rows 12..21. (12,19) is in room1's interior (x=12,
// y=19). carveRoom(room1) sets (12,19) to Empty. So (12,19) is empty.
// But room0's ceiling row 19 was set to Ceiling by carveRoom(room0). Then
// carveRoom(room1) overwrites (12,19) to Empty.
// So the player rising from (12,27) passes through (12,19) and continues rising.
// First solid above (12,27)? Column 12: y=26..20 empty (room0), y=19 empty
// (room1 interior), y=18..12 empty (room1 interior), y=11 Ceiling (room1 ceiling).
// So the player rises to (12,12), standing on (12,11) [Ceiling].
// But wait — the corridor row 23 is at y=23. The player rising from (12,27)
// passes through (12,23) and continues rising. The player doesn't stop at (12,23).
// The player rises all the way to (12,12).
// So the player can reach room1 (rows 12..21) by rising from room0.
// But the reachable set says room1 is NOT reachable. Let me check why.
// The reachable set's flip transition from (12,27,1):
//   ng = -1. solidY = firstSolidInColumn(12, 27, -1).
//   Column 12: y=26..20 empty, y=19 empty, y=18..12 empty, y=11 Ceiling.
//   first solid above is y=11. ny = 11 - (-1) = 12. State (12,12,-1).
// So (12,12,-1) should be reachable. Let me check.
const lv = generateLevelFixed(1);
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
console.log('(12,12) g=-1:', seen.has('12,12,-1'));
console.log('(12,27) g=1:', seen.has('12,27,1'));
// From (12,27,1), the reachable set's walk transition:
//   walk right to (13,27). (13,27) is Wall (border). Blocked.
//   walk left to (11,27). (11,27) is empty (room0). Grounded: (11,28) is Floor
//   (room0 floor). Yes.
// So the player can walk left/right along row 27.
// From (12,27,1), flip to g=-1. The flip transition adds (12,12,-1).
// But wait — the flip transition in the reachable set uses the CURRENT position
// (12,27), not the position after walking. Let me check the order.
// The reachable set processes the queue in BFS order. From (6,27,1), it walks
// left/right along row 27, adding states. Then it flips, adding (6,12,-1) etc.
// From (12,27,1), it flips, adding (12,12,-1).
// Let me check if (12,27,1) is in the seen set.
console.log('(12,27) g=1:', seen.has('12,27,1'));
// If (12,27,1) is reachable, then (12,12,-1) should also be reachable.
// Let me check (6,12,-1) (flip from spawn).
console.log('(6,12) g=-1:', seen.has('6,12,-1'));
// From (6,27,1), flip to g=-1. First solid above (6,27)?
// Column 6: y=26..20 empty (room0), y=19 Ceiling (room0 ceiling). But room1
// doesn't overlap x=6 (room1 x0=11). So (6,19) is Ceiling (room0 ceiling).
// ny = 19 - (-1) = 20. State (6,20,-1).
console.log('(6,20) g=-1:', seen.has('6,20,-1'));
// From (6,20,-1), walk right to (7,20)? (7,20) is empty (room0). Grounded:
// (7,19) is Ceiling (room0 ceiling). Yes.
// Walk to (12,20)? (12,20) is empty (room0 + room1 overlap). Grounded: (12,19)
// is empty (room1 interior). NOT grounded.
// So the player can walk to (11,20,-1) [grounded on room0 ceiling] but not
// (12,20,-1) [not grounded, room1 interior overwrote room0 ceiling].
// From (11,20,-1), the player can't walk to (12,20) because (12,19) is empty
// (not grounded). The player falls.
// With g=-1, the player falls UP. From (11,20,-1), the player rises. First solid
// above (11,20)? Column 11: y=19 empty (room1 interior), y=18..12 empty (room1
// interior), y=11 Ceiling (room1 ceiling). So the player rises to (11,12),
// standing on (11,11) [Ceiling].
// But the reachable set's walk transition from (11,20,-1) to (12,20):
//   nx = 12. (12,20) is empty.
//   solidY = firstSolidInColumn(12, 20, -1) = first solid above (12,20).
//   Column 12: y=19 empty, y=18..12 empty, y=11 Ceiling. first solid is y=11.
//   ny = 11 - (-1) = 12. State (12,12,-1).
// So (12,12,-1) should be added. Let me check.
console.log('(12,12) g=-1:', seen.has('12,12,-1'));
console.log('(11,20) g=-1:', seen.has('11,20,-1'));
console.log('(11,12) g=-1:', seen.has('11,12,-1'));
