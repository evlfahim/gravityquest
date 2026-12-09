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
// Print all reachable states in room 1 (x=11..20).
const states = [...seen].map((k) => { const [x, y, g] = k.split(',').map(Number); return { x, y, g }; });
const r1 = states.filter((s) => s.x >= 11 && s.x <= 21).sort((a, b) => a.x - b.x || a.y - b.y || a.g - b.g);
console.log('room1 reachable:', JSON.stringify(r1));
// Check: is y=17 reachable anywhere?
console.log('y=17 states:', states.filter((s) => s.y === 17).map((s) => `${s.x},${s.y},${s.g}`));
