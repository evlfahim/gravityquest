import { generateLevel } from '../src/core/level';
const seed = Number(process.argv[2] ?? 3);
const lv = generateLevel(seed);
// Room 1: x=11..20, y=10..17. Floor at y=18 (y1+1). Tunnel at ay=17 (room1 floor row).
// Check room 1 interior at y=17 and the tunnel.
console.log('Room1 floor row y=17, cols 11..22:');
for (let x = 11; x <= 22; x++) {
  console.log(`x=${x} y16=${lv.grid[16*lv.width+x]} y17=${lv.grid[17*lv.width+x]} y18=${lv.grid[18*lv.width+x]}`);
}
// The tunnel is at ay=17. Is there a floor under it? y=18 should be Floor.
// But room 1's floor is at y1+1=18. So the tunnel at y=17 sits on room 1's floor.
// Can the player walk from room 1 interior (y=17) to the tunnel? 
// Room 1 interior at y=17: x=11..20 should be empty (it's the floor row, player stands here).
