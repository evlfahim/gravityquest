import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';
function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}
const lv = generateLevel(1);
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
// Check states at y=16 and x=18,19,20.
for (const k of seen) {
  const [x, y, g] = k.split(',').map(Number);
  if (y === 16 && x >= 17) console.log('y=16 state:', k);
}
// Check if x=19 y=16 g=1 is reachable.
console.log('x19y16g1 reachable:', seen.has('19,16,1'));
console.log('x20y16g1 reachable:', seen.has('20,16,1'));
// What about the shaft? x=20, various y.
for (const k of seen) {
  const [x, y, g] = k.split(',').map(Number);
  if (x === 20) console.log('shaft state:', k);
}
