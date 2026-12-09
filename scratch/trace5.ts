import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Room 1 is x=11..19, y=12..21. Check interior at x=19 for rows 12..21.
console.log('Room1 right edge x=19, rows 12..21:');
for (let y = 12; y <= 21; y++) {
  console.log(`y=${y} x18=${lv.grid[y*lv.width+18]} x19=${lv.grid[y*lv.width+19]} x20=${lv.grid[y*lv.width+20]} x21=${lv.grid[y*lv.width+21]}`);
}
console.log('Room2 left edge x=21, rows 6..15:');
for (let y = 6; y <= 15; y++) {
  console.log(`y=${y} x20=${lv.grid[y*lv.width+20]} x21=${lv.grid[y*lv.width+21]} x22=${lv.grid[y*lv.width+22]}`);
}
