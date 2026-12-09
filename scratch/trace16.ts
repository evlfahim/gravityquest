import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';
function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}
const lv = generateLevel(3);
const key = (x: number, y: number, g: number) => `${x},${y},${g}`;
const seen = new Set<string>();
const queue: [number, number, 1 | -1][] = [[lv.spawn.x, lv.spawn.y, 1]];
seen.add(key(lv.spawn.x, lv.spawn.y, 1));
while (queue.length > 0) {
  const [x, y, g] = queue.shift()!;
  for (const d of [-1, 1] as const) {
    const nx = x + d;
    if (isSolid(lv, nx, y)) continue;
    const solidY = firstSolidInColumn(lv, nx, y, g);
    if (solidY < 0 || solidY >= lv.height) continue;
    const ny = solidY - g;
    const k = key(nx, ny, g);
    if (!seen.has(k)) { seen.add(k); queue.push([nx, ny, g]); }
  }
  const ng = (g * -1) as 1 | -1;
  const solidY = firstSolidInColumn(lv, x, y, ng);
  if (solidY >= 0 && solidY < lv.height) {
    const ny = solidY + g;
    const k = key(x, ny, ng);
    if (!seen.has(k)) { seen.add(k); queue.push([x, ny, ng]); }
  }
}
// Check exit reachability per reach3 logic.
const ex = lv.exit.x, ey = lv.exit.y;
console.log('exit', ex, ey);
for (const dx of [-1, 0, 1]) {
  const k1 = `${ex + dx},${ey - 1},1`;
  const k2 = `${ex + dx},${ey - 1},-1`;
  console.log(`dx=${dx}: ${k1}=${seen.has(k1)} ${k2}=${seen.has(k2)}`);
}
// What's at the exit?
console.log('exit tile:', lv.grid[ey * lv.width + ex], 'above:', lv.grid[(ey-1) * lv.width + ex]);
