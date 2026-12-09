import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
const lv = generateLevel(1);
for (let y = 18; y <= 28; y += 1) {
  let row = '';
  for (let x = 1; x <= 20; x += 1) {
    const t = lv.grid[y * lv.width + x];
    row += t === 0 ? '.' : t === 1 ? '#' : t === 2 ? '=' : '^';
  }
  console.log(`y=${y}: ${row}`);
}
console.log('room0 floor row:', 27 + 1);
