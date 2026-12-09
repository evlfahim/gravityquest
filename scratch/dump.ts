import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

// Dump the grid around a specific room boundary to see what's blocking.
const seed = Number(process.argv[2] ?? 1);
const roomIdx = Number(process.argv[3] ?? 5);
const lv = generateLevel(seed);
const a = lv.rooms[roomIdx - 1];
const b = lv.rooms[roomIdx];
console.log(`seed=${seed} room ${roomIdx - 1} [${a.x0}-${a.x1}] y[${a.y0}-${a.y1}] -> room ${roomIdx} [${b.x0}-${b.x1}] y[${b.y0}-${b.y1}]`);

const x0 = Math.max(0, a.x1 - 2);
const x1 = Math.min(lv.width - 1, b.x1 + 2);
const y0 = Math.max(0, Math.min(a.y0, b.y0) - 2);
const y1 = Math.min(lv.height - 1, Math.max(a.y1, b.y1) + 2);

const chars: Record<number, string> = { 0: '.', 1: '#', 2: '=', 3: '^' };
for (let y = y0; y <= y1; y += 1) {
  let row = `y=${String(y).padStart(2)} `;
  for (let x = x0; x <= x1; x += 1) {
    row += chars[lv.grid[y * lv.width + x]] ?? '?';
  }
  console.log(row);
}
console.log(`x range: ${x0}..${x1}`);