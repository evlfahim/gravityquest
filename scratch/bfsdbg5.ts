import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

const lv = generateLevel(1);
// Room 0 = [1-12]x[20-27]. Player at (12,27) g=1.
// Walk right to (13,27): solid (wall). So the player can't walk right at row 27.
// The corridor is at row 23 (room0 center y). Player must reach row 23 first.
// Room 0 interior rows 20-27. Player at (12,27) can walk left/right along row 27.
// To reach row 23, the player needs to... there's no vertical movement without flipping!
// Flip at (12,27): gravity becomes -1, player falls UP to the ceiling of room 0.
// Room 0 ceiling is at row 19 (y0-1 = 20-1 = 19). So player lands at (12,20) g=-1.
// Then walk right along row 20 to (13,20)? Is (13,20) solid?
console.log('(13,20) solid?', isSolid(lv, 13, 20));
console.log('(13,21) solid?', isSolid(lv, 13, 21));
console.log('(13,22) solid?', isSolid(lv, 13, 22));
console.log('(13,23) solid?', isSolid(lv, 13, 23));
// The corridor at row 23 goes from ax=6 to bx=15. Check (13,23):
console.log('first solid above (13,23) g=-1:', firstSolidInColumn(lv, 13, 23, -1));
console.log('first solid below (13,23) g=1:', firstSolidInColumn(lv, 13, 23, 1));
// Check the corridor row 23 from x=6 to x=15:
for (let x = 6; x <= 15; x += 1) {
  console.log(`(${x},23) solid?`, isSolid(lv, x, 23), 'above:', firstSolidInColumn(lv, x, 23, -1), 'below:', firstSolidInColumn(lv, x, 23, 1));
}
