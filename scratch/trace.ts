import { generateLevel, Tile } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

const seed = Number(process.argv[2] ?? 1);
const lv = generateLevel(seed);
const key = (x: number, y: number, g: number) => `${x},${y},${g}`;
const seen = new Set<string>();
const queue: [number, number, 1 | -1][] = [[lv.spawn.x, lv.spawn.y, 1]];
seen.add(key(lv.spawn.x, lv.spawn.y, 1));
const parent = new Map<string, string>();
while (queue.length > 0) {
  const [x, y, g] = queue.shift()!;
  for (const d of [-1, 1] as const) {
    const nx = x + d;
    if (isSolid(lv, nx, y)) continue;
    const solidY = firstSolidInColumn(lv, nx, y, g);
    if (solidY < 0 || solidY >= lv.height) continue;
    const ny = solidY - g;
    const k = key(nx, ny, g);
    if (!seen.has(k)) { seen.add(k); parent.set(k, key(x, y, g)); queue.push([nx, ny, g]); }
  }
  const ng = (g * -1) as 1 | -1;
  const solidY = firstSolidInColumn(lv, x, y, ng);
  if (solidY >= 0 && solidY < lv.height) {
    const ny = solidY + g;
    const k = key(x, ny, ng);
    if (!seen.has(k)) { seen.add(k); parent.set(k, key(x, y, g)); queue.push([x, ny, ng]); }
  }
}
console.log('reachable states:', seen.size);
// Print reachable states near the exit and the shaft column.
const ex = lv.exit.x, ey = lv.exit.y;
console.log('exit', ex, ey);
for (const k of seen) {
  const [x, y, g] = k.split(',').map(Number);
  if (Math.abs(x - ex) <= 3 && Math.abs(y - ey) <= 3) console.log('near exit:', k);
}
// Print the shaft column states (gapX). Find gapX from rooms.
console.log('rooms:', JSON.stringify(lv.rooms));
// Print all reachable states in the rightmost region (x >= 45).
const right = [...seen].filter((k) => { const [x] = k.split(',').map(Number); return x >= 45; });
console.log('reachable x>=45:', right.sort());