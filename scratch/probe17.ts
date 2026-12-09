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
// Remove ALL shaft side walls.
for (let y = 1; y < lv.height - 1; y += 1) {
  if (lv.grid[y * lv.width + 14] === 2) lv.grid[y * lv.width + 14] = 0;
  if (lv.grid[y * lv.width + 16] === 3) lv.grid[y * lv.width + 16] = 0;
}
lv.grid[22 * lv.width + 12] = 0;
lv.grid[23 * lv.width + 14] = 0;
lv.grid[22 * lv.width + 15] = 0;
lv.grid[11 * lv.width + 15] = 3;
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
// Check room2 reachability. Room2 = [21-28]x[6-15].
for (const r of lv.rooms) {
  let count = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (seen.has(`${x},${y},1`) || seen.has(`${x},${y},-1`)) count += 1;
    }
  }
  console.log(` room ${r.id}: ${count} reachable cells`);
}
// The player reached room1 (20 cells). Can the player reach room2?
// Room1->room2 corridor: row 16, x=15..24. Shaft at x=24.
// Room2 = [21-28]x[6-15]. Floor row 16. Ceiling row 5.
// The corridor row 16 is room2's floor row. So the corridor connects to room2's floor.
// The player at (15,14) g=1 (between room1 and corridor) — can the player reach
// the corridor row 16?
// From (15,14) g=1, the player is standing on (15,15) [corridor ceiling].
// Walk right to (16,14)? (16,14) is empty (patched). Grounded: (16,15) is Ceiling
// (corridor ceiling). Yes.
// Walk to (17,14)? (17,14) is Wall (border). Blocked.
// Hmm. The corridor row 16 spans x=15..24, but the player is at row 14.
// The player can't reach row 16 by walking.
// Let me check: is (15,14) even reachable?
console.log('(15,14) g=1:', seen.has('15,14,1'));
console.log('(15,14) g=-1:', seen.has('15,14,-1'));
// From (15,12,-1) [room1 ceiling], flip to g=1. Player falls.
// First solid below (15,12)? Column 15: y=13, 14 empty, y=15 Ceiling (corridor ceiling).
// So the player stops at (15,14), standing on (15,15). State (15,14,1).
// Is (15,14,1) in the seen set?
console.log('(15,14) g=1:', seen.has('15,14,1'));
// From (15,14,1), the reachable set's walk transition:
//   walk right to (16,14). (16,14) is empty (patched).
//   solidY = firstSolidInColumn(16, 14, 1) = first solid below (16,14) with g=1.
//   Column 16: y=15 Ceiling (corridor ceiling). So first solid below is y=15.
//   ny = 15 - 1 = 14. State (16,14,1).
//   Is (16,14,1) in the seen set?
console.log('(16,14) g=1:', seen.has('16,14,1'));
// From (16,14,1), walk right to (17,14). (17,14) is Wall. Blocked.
// So the player can reach (16,14,1) but not (17,14).
// The corridor row 16 spans x=15..24, but the player is at row 14.
// The player can't reach row 16.
// WAIT — the corridor carveLine(15,24,16) sets row 16 Empty, row 17 Floor, row 15
// Ceiling for x=15..24. So the corridor has a floor at row 17 and ceiling at row 15.
// The player at (15,16) g=1 stands on (15,17) [Floor]. But how does the player
// get to (15,16)?
// From (15,14,1), the player is standing on (15,15) [Ceiling]. To reach (15,16),
// the player must... the player can't move down (gravity pulls down, but the
// player is already on a surface).
// Actually, the player CAN move down if there's no surface. From (15,14,1), if
// (15,15) were empty, the player would fall to (15,16). But (15,15) is Ceiling
// (solid). So the player is stuck at (15,14).
// The player needs to reach the corridor row 16. The corridor has a floor at row 17.
// The player must fall from above row 16 to row 16 (standing on row 17).
// From (15,12,-1) [room1 ceiling], flip to g=1. Player falls. First solid below
// (15,12)? Column 15: y=13, 14 empty, y=15 Ceiling. Player stops at (15,14).
// The player can't fall past (15,15) [Ceiling].
// UNLESS: (15,15) is empty. But the corridor ceiling is at row 15. (15,15) is
// Ceiling (solid).
// Hmm. The corridor ceiling blocks the player from falling into the corridor.
// The player needs an opening in the corridor ceiling.
// This is getting too complicated. Let me just patch the generator and test
// empirically.
console.log('done');
