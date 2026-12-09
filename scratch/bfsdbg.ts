import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

const lv = generateLevel(1);
// spawn (6,27) g=1. Check the walk transition from spawn.
console.log('spawn cell solid?', isSolid(lv, 6, 27));
console.log('first solid below (6,27) g=1:', firstSolidInColumn(lv, 6, 27, 1));
console.log('first solid above (6,27) g=-1:', firstSolidInColumn(lv, 6, 27, -1));
// walk right from (6,27): (7,27)
console.log('(7,27) solid?', isSolid(lv, 7, 27), 'first solid below:', firstSolidInColumn(lv, 7, 27, 1));
