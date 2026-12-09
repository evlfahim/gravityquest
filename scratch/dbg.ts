import { generateLevel, Tile } from '../src/core/level';
import { isSolid } from '../src/core/physics';

const seed = Number(process.argv[2] ?? 1);
const lv = generateLevel(seed);
console.log('rooms:', JSON.stringify(lv.rooms));
console.log('spawn', lv.spawn, 'exit', lv.exit);

// Print a coarse map: '#' wall, '.' empty, 'F' floor, 'C' ceiling, 'S' spawn, 'E' exit
const chars: string[][] = [];
for (let y = 0; y < lv.height; y++) {
  const row: string[] = [];
  for (let x = 0; x < lv.width; x++) {
    const t = lv.grid[y * lv.width + x];
    let c = '.';
    if (t === Tile.Wall) c = '#';
    else if (t === Tile.Floor) c = 'F';
    else if (t === Tile.Ceiling) c = 'C';
    row.push(c);
  }
  chars.push(row);
}
chars[lv.spawn.y][lv.spawn.x] = 'S';
chars[lv.exit.y][lv.exit.x] = 'E';
console.log(chars.map((r) => r.join('')).join('\n'));