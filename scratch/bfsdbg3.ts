import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

const lv = generateLevel(1);
// Room 0 = [1-12]x[20-27]. Player at (12,27) g=1 (right edge of room 0).
// Walk right to (13,27): is it solid?
console.log('(13,27) solid?', isSolid(lv, 13, 27));
console.log('first solid below (13,27) g=1:', firstSolidInColumn(lv, 13, 27, 1));
// The corridor at ay=23 (room0 center y = floor((20+27)/2)=23) connects to shaft at bx=15.
// Check the corridor row 23:
let row = '';
for (let x = 0; x < lv.width; x += 1) {
  const t = lv.grid[23 * lv.width + x];
  row += t === 0 ? '.' : t === 1 ? '#' : t === 2 ? '=' : '^';
}
console.log('row 23:', row);
// Check shaft column 15 at row 23:
console.log('shaft (15,23) solid?', isSolid(lv, 15, 23));
console.log('first solid above (15,23) g=-1:', firstSolidInColumn(lv, 15, 23, -1));
console.log('first solid below (15,23) g=1:', firstSolidInColumn(lv, 15, 23, 1));
