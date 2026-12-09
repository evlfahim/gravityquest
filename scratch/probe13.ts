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
lv.grid[22 * lv.width + 12] = 0;
lv.grid[23 * lv.width + 14] = 0;
lv.grid[22 * lv.width + 15] = 0;
lv.grid[11 * lv.width + 15] = 3;
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
// Room1 has 8 reachable cells. Which ones?
for (let y = 12; y <= 21; y += 1) {
  let row = '';
  for (let x = 11; x <= 19; x += 1) {
    const g1 = seen.has(`${x},${y},1`) ? '1' : ' ';
    const gm = seen.has(`${x},${y},-1`) ? 'm' : ' ';
    row += g1 + gm;
  }
  console.log(`y=${y}: ${row}`);
}
// Room1 = [11-19]x[12-21]. The shaft wall at x=14 (Floor for all y) splits room1.
// Left part x=11..13, right part x=15..19 (x=15 shaft, x=16 ceiling wall, x=17..19).
// The player reached (12,12,-1) [room1 left part, ceiling]. Can the player walk
// right within room1's left part?
// From (12,12,-1), walk right to (13,12). (13,12) is empty (room1 interior).
// Grounded: (13,11) — room1 ceiling row 11 spans x=11..19. (13,11) is Ceiling.
// Yes, grounded. State (13,12,-1).
// Walk to (14,12)? (14,12) is Floor (shaft wall) — SOLID. Blocked.
// So the player can reach (13,12,-1) but not (14,12).
// The shaft wall at x=14 blocks access to the shaft and room1's right part.
// The player can't reach room1's right part (x=15..19) or the shaft.
// So the player can't progress to room2.
// THE FIX: the shaft wall at x=14 should not overwrite room1's interior.
// carveShaft should only carve the column empty where currently Wall, and NOT
// write side walls. Let me apply this fix more thoroughly.
// Actually, the shaft wall at x=14 is Floor for ALL y (1..30). This overwrites:
// - Room1 interior (rows 12..21) at x=14: should be empty, but is Floor.
// - Room0 interior (rows 20..27) at x=14: x=14 is outside room0 (x1=12), so no.
// - Corridor row 23 at x=14: should be empty, but is Floor.
// The fix: carveShaft should NOT write side walls at all. Just carve the column
// empty where currently Wall.
// Let me apply: remove all Floor at x=14 and Ceiling at x=16 (restore to what
// they should be). But I can't easily "restore" — the original tiles are gone.
// Let me just re-generate with a patched generator.
console.log('need to patch generator');
