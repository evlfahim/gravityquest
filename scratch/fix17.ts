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
  grid[idx(bx, ay - 1, width)] = 0;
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

// Debug seed 1 with fix16. Print the map and trace the path from room1 to room2.
const lv = generateLevelFixed(1);
console.log('rooms:', lv.rooms.map(r => `[${r.x0}-${r.x1}]x[${r.y0}-${r.y1}]`).join(' '));
console.log('spawn:', lv.spawn, 'exit:', lv.exit);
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
// Check specific cells around the corridor room1->room2.
// Room1 = [11-19]x[12-21]. Room2 = [21-28]x[6-15].
// Corridor row 16, x=15..24. Shaft at x=24.
console.log('(19,14) g=1:', seen.has('19,14,1'));
console.log('(19,14) g=-1:', seen.has('19,14,-1'));
console.log('(20,16) tile:', lv.grid[16 * lv.width + 20]);
console.log('(24,16) tile:', lv.grid[16 * lv.width + 24]);
console.log('(24,15) tile:', lv.grid[15 * lv.width + 24]);
console.log('(24,16) g=1:', seen.has('24,16,1'));
console.log('(24,6) g=-1:', seen.has('24,6,-1'));
// The player at (19,14,1) can walk right to (20,14)? (20,14) is Wall. Blocked.
// The player can't reach the corridor because the border wall at x=20 blocks.
// The corridor row 16 spans x=15..24, carving through the border wall at x=20.
// So (20,16) is empty (corridor). But the player is at row 14, not 16.
// The player can't reach row 16 by walking.
// fix16 carves the corridor ceiling at the shaft column: (24,15) is empty.
// The player at (24,14,1) can fall through (24,15) [empty] to (24,16) [corridor].
// But the player can't reach (24,14) because the border wall at x=20 blocks.
// The player needs to reach the corridor row 16 from room1.
// The player at (19,14,1) can walk right to (20,14)? (20,14) is Wall. Blocked.
// The player can't reach the corridor.
// THE FIX: the corridor should be walkable from room1 to the shaft.
// The player needs to reach the corridor row 16. The corridor has a floor at row 17.
// The player must fall from above row 16 to row 16 (standing on row 17).
// From (19,12,-1) [room1 ceiling], flip to g=1. Player falls. But the corridor
// ceiling (row 15) blocks the fall.
// fix16 carves the corridor ceiling at the shaft column (x=24), but NOT at x=19.
// So the player at (19,12,-1) can't fall through the corridor ceiling at x=19.
// THE FIX: the corridor ceiling should have an opening at the shaft column, and
// the player should be able to reach the shaft column.
// But the player can't reach the shaft column because the border wall at x=20
// blocks the corridor.
// I think the fundamental issue is that the corridor is not walkable from room1
// to the shaft. The corridor is blocked by the border wall at x=20.
// THE FIX: the corridor should be carved with floor AND ceiling on both legs,
// and the shaft should be carved to connect the corridor to the next room.
// Actually, let me just try carving the corridor as a full L-shaped path with
// floor and ceiling on both legs, and see if that works.
console.log('done');
