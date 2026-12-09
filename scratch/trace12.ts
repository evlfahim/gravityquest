import { generateLevel } from '../src/core/level';
const seed = Number(process.argv[2] ?? 3);
const lv = generateLevel(seed);
const rooms = lv.rooms;
// pair 1->2: a=room1, b=room2
const a = rooms[1], b = rooms[2];
const gapX = a.x1 < b.x0 ? a.x1 + 1 : b.x1 + 1;
const ay = a.y1, by = b.y1;
console.log(`pair 1->2: a=[${a.x0}..${a.x1}]x[${a.y0}..${a.y1}] b=[${b.x0}..${b.x1}]x[${b.y0}..${b.y1}]`);
console.log(`gapX=${gapX} ay=${ay} by=${by}`);
// Print shaft column and neighbors for rows around ay..by.
const sy0 = Math.min(ay, by), sy1 = Math.max(ay, by);
console.log(`shaft rows ${sy0}..${sy1}, cols ${gapX-1}..${gapX+1}:`);
for (let y = sy0 - 2; y <= sy1 + 2; y++) {
  if (y < 0 || y >= lv.height) continue;
  console.log(`y=${y} L=${lv.grid[y*lv.width+gapX-1]} S=${lv.grid[y*lv.width+gapX]} R=${lv.grid[y*lv.width+gapX+1]}`);
}
