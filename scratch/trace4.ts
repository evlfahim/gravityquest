import { generateLevel, Tile } from '../src/core/level';
const lv = generateLevel(1);
// Print a window around gapX=20, rows 5..25, cols 17..24
const chars = '.#FC';
for (let y = 5; y <= 25; y++) {
  let row = `y=${String(y).padStart(2)} `;
  for (let x = 17; x <= 24; x++) {
    row += chars[lv.grid[y * lv.width + x]];
  }
  console.log(row);
}
console.log('cols:      1723 4567 8 -> 17..24');
