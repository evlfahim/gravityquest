import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
const lv = generateLevel(1);
// shaft at bx of room1 center: room1 = [11-19]x[12-21], center x = 15
for (const x of [14, 15, 16]) {
  let col = '';
  for (let y = 0; y < lv.height; y += 1) {
    const t = lv.grid[y * lv.width + x];
    col += t === 0 ? '.' : t === 1 ? '#' : t === 2 ? '=' : '^';
  }
  console.log(`x=${x}: ${col}`);
}
