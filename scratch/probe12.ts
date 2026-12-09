import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

const lv = generateLevel(1);
// (12,19) is empty (tile 0)? Room0 ceiling row 19 should be Ceiling.
// Room0 = [1-12]x[20-27]. Ceiling row y0-1 = 19. carveRoom sets row 19 to Ceiling
// for x=1..12. But (12,19) is empty. Why?
// The corridor carveLine(6,15,23) set row 22 to Ceiling, row 24 to Floor, row 23
// to Empty for x=6..15. That doesn't touch row 19.
// Room1 = [11-19]x[12-21]. Room1's ceiling row 11. Room1's floor row 22.
// Room1's interior rows 12..21. (12,19) is in room1's interior (x=12, y=19).
// carveRoom(room1) sets rows 12..21 to Empty for x=11..19. So (12,19) is Empty
// (room1 interior), overwriting room0's Ceiling at row 19.
// So (12,19) is empty because room1's interior overlaps room0's ceiling.
// This means the player at (12,27) g=1 can flip to g=-1 and rise past row 22
// (if row 22 were empty) through row 19 into room1.
// But (12,22) is Ceiling (solid). Blocked.
// Let me check: what if I also patch (12,22) to empty?
lv.grid[22 * lv.width + 12] = 0; // opening in room1 floor at x=12
lv.grid[23 * lv.width + 14] = 0; // corridor not overwritten
lv.grid[22 * lv.width + 15] = 0; // opening in room1 floor at shaft
lv.grid[11 * lv.width + 15] = 3; // restore room1 ceiling
// Now trace: from (12,27) g=1, flip to g=-1. First solid above (12,27)?
// Column 12: y=26..23 empty (room0 + corridor), y=22 empty (patched), y=21..12
// empty (room1 interior), y=11 Ceiling (room1 ceiling). So first solid above is
// y=11. ny = 11 - (-1) = 12. State (12,12,-1). The player is in room1!
console.log('(12,22) tile:', lv.grid[22 * lv.width + 12]);
console.log('(12,11) tile:', lv.grid[11 * lv.width + 12]);
// But wait — the reachable set's flip transition from (12,27,1):
//   ng = -1. solidY = firstSolidInColumn(12, 27, -1).
//   Column 12: y=26..23 empty, y=22 empty (patched), y=21..12 empty, y=11 Ceiling.
//   first solid above is y=11. ny = 11 - (-1) = 12. State (12,12,-1).
// So (12,12,-1) should be reachable. Let me verify with the full reachable set.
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
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
console.log('(12,12) g=-1:', seen.has('12,12,-1'));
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
