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
  // Vertical leg at column bx. The corridor ends at (bx, ay). Room b's interior
  // is rows by0..by1. If ay is within room b's vertical range, the corridor
  // already connects to room b. Otherwise, carve an opening in room b's boundary
  // so the player can fall/rise from the corridor into room b, and preserve the
  // opposite boundary as a landing surface.
  if (ay < b.y0) {
    // Corridor is above room b: player falls in through the ceiling opening.
    grid[idx(bx, b.y0 - 1, width)] = 0; // ceiling opening
    // Room b's floor (by1+1) stays solid (landing surface for g=+1).
    for (let y = b.y0; y <= b.y1; y += 1) grid[idx(bx, y, width)] = 0;
  } else if (ay > b.y1) {
    // Corridor is below room b: player rises in through the floor opening.
    grid[idx(bx, b.y1 + 1, width)] = 0; // floor opening
    // Room b's ceiling (by0-1) stays solid (landing surface for g=-1).
    for (let y = b.y0; y <= b.y1; y += 1) grid[idx(bx, y, width)] = 0;
  } else {
    // Corridor is within room b's vertical range: already connected.
    // Ensure the shaft column is clear through room b.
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
  if (!ok) console.log(`seed=${seed} UNREACHABLE`);
}
console.log(`reachable: ${okCount}/${N}`);
