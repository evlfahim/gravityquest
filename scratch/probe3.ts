import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Room1 = [11-19]x[12-21]. Shaft at x=15 (carved full height, col14=Floor col16=Ceiling).
// Room1 interior x 11..19, rows 12..21. The shaft column x=15 passes THROUGH room1's interior.
// But carveShaft set col 14 to Floor for ALL y — overwriting room1's interior at x=14!
// Check room1 interior row 16 (corridor row from room1->room2):
for (let x = 11; x <= 20; x += 1) {
  console.log(`y=16: x=${x} tile=${lv.grid[16*64+x]}`);
}
console.log('---');
// Room1 interior rows 12..21 at x=14:
for (let y = 12; y <= 21; y += 1) {
  console.log(`x=14 y=${y} tile=${lv.grid[y*64+14]}`);
}
