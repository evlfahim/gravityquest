import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Room 1 x=11..19. Check x=19 (right wall) and x=20 (shaft) for rows 12..21.
console.log('Room1 right edge + shaft, rows 12..21:');
for (let y = 12; y <= 21; y++) {
  console.log(`y=${y} x18=${lv.grid[y*lv.width+18]} x19=${lv.grid[y*lv.width+19]} x20=${lv.grid[y*lv.width+20]} x21=${lv.grid[y*lv.width+21]}`);
}
console.log('Tunnel row ay=16, cols 15..22:');
for (let x = 15; x <= 22; x++) {
  console.log(`x=${x} y15=${lv.grid[15*lv.width+x]} y16=${lv.grid[16*lv.width+x]} y17=${lv.grid[17*lv.width+x]}`);
}
