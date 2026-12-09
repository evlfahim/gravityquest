import { generateLevel } from '../src/core/level';
for (const seed of [1,2,3,4,5,7]) {
  const lv = generateLevel(seed);
  console.log(`seed=${seed} spawn=(${lv.spawn.x},${lv.spawn.y}) exit=(${lv.exit.x},${lv.exit.y})`);
  console.log(' rooms:', lv.rooms.map(r=>`[${r.x0}-${r.x1}]x[${r.y0}-${r.y1}]`).join(' '));
  // print a coarse map
  const lines: string[] = [];
  for (let y = 0; y < lv.height; y += 1) {
    let row = '';
    for (let x = 0; x < lv.width; x += 1) {
      const t = lv.grid[y * lv.width + x];
      row += t === 0 ? '.' : t === 1 ? '#' : t === 2 ? '=' : '^';
    }
    lines.push(row);
  }
  console.log(lines.join('\n'));
}
