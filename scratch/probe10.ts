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

// Let me just manually patch the grid for seed 1 and test connectivity.
// Fix: (14,23) should be empty (corridor not overwritten by shaft wall).
// And (15,22) should be empty (opening in room1's floor at shaft column).
// And (15,11) should stay Ceiling (room1 ceiling, player stops there).
const lv = generateLevel(1);
// Apply fixes:
lv.grid[23 * lv.width + 14] = 0; // (14,23) empty (corridor)
lv.grid[22 * lv.width + 15] = 0; // (15,22) empty (opening in room1 floor)
// (15,11) is already Ceiling? Let me check.
console.log('(15,11) tile:', lv.grid[11 * lv.width + 15]);
// carveShaft set y=1..30 empty, so (15,11) is empty. Need to restore it to Ceiling.
// Room1 ceiling row 11 spans x=11..19. (15,11) should be Ceiling.
lv.grid[11 * lv.width + 15] = 3; // restore room1 ceiling
// Now check connectivity.
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
let ok = false;
for (const dx of [-1, 0, 1]) {
  if (seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},1`) || seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},-1`)) ok = true;
}
console.log('exit reachable:', ok);
// Check room1 reachability.
for (const r of lv.rooms) {
  let count = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (seen.has(`${x},${y},1`) || seen.has(`${x},${y},-1`)) count += 1;
    }
  }
  console.log(` room ${r.id}: ${count} reachable cells`);
}
