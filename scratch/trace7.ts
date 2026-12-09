import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Room 1: x=11..19, y=12..21. Floor at y1+1=22, ceiling at y0-1=11.
// But the tunnel is at ay=16. Check what's at x=18,19,20 for rows 14..18.
console.log('rows 14..18, cols 17..21:');
for (let y = 14; y <= 18; y++) {
  let row = `y=${y}: `;
  for (let x = 17; x <= 21; x++) row += `${lv.grid[y*lv.width+x]} `;
  console.log(row);
}
// The tunnel at ay=16: is the player able to stand there? Check floor below.
console.log('floor check at tunnel: x=18 y17=', lv.grid[17*lv.width+18], 'x=19 y17=', lv.grid[17*lv.width+19]);
// Can the player walk from room1 interior (x=18,y=16) to x=19? x=19 y=16 is 0 (empty). 
// But is there a floor under x=19 y=16? y=17 x=19 = 2 (Floor). Yes.
// So why can't BFS reach x=19? Let me check the BFS from spawn more carefully.
