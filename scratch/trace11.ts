import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';
function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}
const seed = Number(process.argv[2] ?? 3);
const lv = generateLevel(seed);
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
const states = [...seen].map((k) => { const [x, y, g] = k.split(',').map(Number); return { x, y, g }; });
const xs = states.map((s) => s.x);
console.log(`seed=${seed} reachable=${seen.size} x range=${Math.min(...xs)}..${Math.max(...xs)} exit=(${lv.exit.x},${lv.exit.y})`);
console.log('rooms:', JSON.stringify(lv.rooms));
// Find the max-x reachable state and what's around it.
const maxX = Math.max(...xs);
const nearMax = states.filter((s) => s.x >= maxX - 2).sort((a, b) => a.x - b.x || a.y - b.y);
console.log('near max x:', JSON.stringify(nearMax));
