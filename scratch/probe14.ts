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

// The shaft wall at x=14 blocks room1. Let me remove the shaft side walls entirely
// (restore x=14 and x=16 to what they should be) and see if the level becomes
// solvable. But I can't restore the original tiles. Let me just remove the Floor
// at x=14 and Ceiling at x=16 for rows that should be empty.
// Actually, let me just patch the generator directly and test.
// For now, let me check: if x=14 were all empty (no shaft wall), would room1 be
// reachable?
const lv = generateLevel(1);
// Remove shaft side walls: x=14 (Floor) and x=16 (Ceiling) for all y.
// But x=16 Ceiling is room1's... no, room1 ceiling is row 11. x=16 Ceiling for
// all y is the shaft right wall. Removing it might break other things.
// Let me just remove x=14 Floor for all y (the shaft left wall).
for (let y = 1; y < lv.height - 1; y += 1) {
  if (lv.grid[y * lv.width + 14] === 2) lv.grid[y * lv.width + 14] = 0;
}
// Also patch the corridor and room1 floor opening.
lv.grid[22 * lv.width + 12] = 0;
lv.grid[23 * lv.width + 14] = 0;
lv.grid[22 * lv.width + 15] = 0;
lv.grid[11 * lv.width + 15] = 3;
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
let ok = false;
for (const dx of [-1, 0, 1]) {
  if (seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},1`) || seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},-1`)) ok = true;
}
console.log('exit reachable:', ok);
for (const r of lv.rooms) {
  let count = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (seen.has(`${x},${y},1`) || seen.has(`${x},${y},-1`)) count += 1;
    }
  }
  console.log(` room ${r.id}: ${count} reachable cells`);
}
