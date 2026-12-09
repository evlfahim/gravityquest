import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';
function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}
const lv = generateLevel(1);
const rooms = lv.rooms;
// Print gapX for each consecutive pair.
for (let i = 1; i < rooms.length; i++) {
  const a = rooms[i - 1], b = rooms[i];
  const gapX = a.x1 < b.x0 ? a.x1 + 1 : b.x1 + 1;
  const ay = Math.floor((a.y0 + a.y1) / 2);
  const by = Math.floor((b.y0 + b.y1) / 2);
  console.log(`pair ${i-1}->${i}: a=[${a.x0}..${a.x1}]x[${a.y0}..${a.y1}] b=[${b.x0}..${b.x1}]x[${b.y0}..${b.y1}] gapX=${gapX} ay=${ay} by=${by}`);
}
// Check the shaft column for pair 1->2 (gapX).
const a = rooms[1], b = rooms[2];
const gapX = a.x1 < b.x0 ? a.x1 + 1 : b.x1 + 1;
const ay = Math.floor((a.y0 + a.y1) / 2);
const by = Math.floor((b.y0 + b.y1) / 2);
console.log('shaft column gapX=', gapX);
for (let y = 0; y < lv.height; y++) {
  const t = lv.grid[y * lv.width + gapX];
  const tl = lv.grid[y * lv.width + (gapX - 1)];
  const tr = lv.grid[y * lv.width + (gapX + 1)];
  console.log(`y=${y} left=${tl} shaft=${t} right=${tr}`);
}
