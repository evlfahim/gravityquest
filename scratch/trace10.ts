import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Room 1 interior x=11..19, y=12..21. Check column x=18 rows 12..22.
console.log('column x=18, rows 12..22:');
for (let y = 12; y <= 22; y++) console.log(`y=${y}: ${lv.grid[y*lv.width+18]}`);
console.log('column x=19, rows 12..22:');
for (let y = 12; y <= 22; y++) console.log(`y=${y}: ${lv.grid[y*lv.width+19]}`);
// The tunnel is at ay=16. Player at x=18 y=14 g=1. Can they fall to y=16?
// firstSolidInColumn(18, 14, 1): y=15 is 3 (ceiling) -> solid. So they stop at y=14.
// The ceiling at y=15 blocks the fall! The tunnel's ceiling row (ay-1=15) is above the tunnel.
// So the player at y=14 can't fall through the ceiling at y=15 to reach the tunnel at y=16.
console.log('---');
console.log('The tunnel ceiling at y=15 blocks falling from y=14 to y=16.');
console.log('Player needs to be IN the tunnel row (y=16) to walk it.');
console.log('But room 1 interior at y=16 is x=11..18 (open), and the tunnel extends to x=19,20.');
console.log('Can the player reach y=16 from room 1 interior? Check x=11..18 at y=16.');
for (let x = 11; x <= 18; x++) console.log(`x=${x} y16=${lv.grid[16*lv.width+x]} y15=${lv.grid[15*lv.width+x]} y17=${lv.grid[17*lv.width+x]}`);
