import { generateLevel } from '../src/core/level';
const lv = generateLevel(3);
// Room 1: x=11..20, y=10..17. Check column x=15 rows 10..18.
console.log('column x=15, rows 10..18:');
for (let y = 10; y <= 18; y++) console.log(`y=${y}: ${lv.grid[y*lv.width+15]}`);
// Check ledges in room 1.
console.log('ledges:', JSON.stringify(lv.ledges.filter((l) => l.x >= 11 && l.x <= 20)));
