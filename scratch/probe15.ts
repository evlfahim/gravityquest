import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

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

const lv = generateLevel(1);
for (let y = 1; y < lv.height - 1; y += 1) {
  if (lv.grid[y * lv.width + 14] === 2) lv.grid[y * lv.width + 14] = 0;
}
lv.grid[22 * lv.width + 12] = 0;
lv.grid[23 * lv.width + 14] = 0;
lv.grid[22 * lv.width + 15] = 0;
lv.grid[11 * lv.width + 15] = 3;
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
// Room1 now has 12 reachable cells. Which ones?
for (let y = 12; y <= 21; y += 1) {
  let row = '';
  for (let x = 11; x <= 19; x += 1) {
    const g1 = seen.has(`${x},${y},1`) ? '1' : ' ';
    const gm = seen.has(`${x},${y},-1`) ? 'm' : ' ';
    row += g1 + gm;
  }
  console.log(`y=${y}: ${row}`);
}
// Room1 right part x=15..19. The shaft right wall at x=16 (Ceiling for all y)
// blocks access. Let me also remove x=16 Ceiling.
for (let y = 1; y < lv.height - 1; y += 1) {
  if (lv.grid[y * lv.width + 16] === 3) lv.grid[y * lv.width + 16] = 0;
}
const seen2 = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
let ok = false;
for (const dx of [-1, 0, 1]) {
  if (seen2.has(`${lv.exit.x + dx},${lv.exit.y - 1},1`) || seen2.has(`${lv.exit.x + dx},${lv.exit.y - 1},-1`)) ok = true;
}
console.log('exit reachable (no shaft walls):', ok);
for (const r of lv.rooms) {
  let count = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (seen2.has(`${x},${y},1`) || seen2.has(`${x},${y},-1`)) count += 1;
    }
  }
  console.log(` room ${r.id}: ${count} reachable cells`);
}
