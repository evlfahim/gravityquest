import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Room0 = [1-12]x[20-27], Room1 = [11-19]x[12-21]. They overlap at x=11..12, rows 20..21.
// But room0's ceiling row is 19 and room1's floor row is 22. The overlap region rows 20..21
// is carved empty by BOTH rooms. So room0 and room1 ARE connected at x=11..12!
// Wait, but the reachable set showed room1 has only 8 reachable cells (x=11..13, rows 12..21
// partially). Let me check: from room0 at (12,21) g=1, can the player walk up? No — gravity
// pulls down. The player stands on room0's floor row 28. To get to room1 (rows 12..21),
// the player must flip gravity to walk on the ceiling.
// Room0 ceiling row 19. Player at (12,20) g=-1 stands on ceiling row 19.
// Room1 interior rows 12..21 at x=11..13 (left of shaft wall x=14).
// From (12,20) g=-1, walk right to (13,20)? (13,20) is empty (room1 interior? no — room1 x0=11,
// so x=13 IS in room1). Actually room1 = [11-19]x[12-21], so (13,20) is room1 interior, empty.
// But wait — the shaft wall at x=14 is Floor for all y. And room1's floor row 22 spans x=11..19.
// Hmm, but the corridor carveLine(6,15,23) set row 22 to Ceiling for x=6..15.
// Let me just check what the reachable set says about room1.
// From the earlier output: room1 states include (11,12) g=-1, (12,12) g=-1, (13,12) g=-1,
// (12,14) g=-1, (13,14) g=-1, (11,21) g=1, (12,21) g=1, (13,21) g=1.
// So the player CAN reach room1's left part (x=11..13). But the shaft wall at x=14 blocks
// access to the shaft column x=15 and thus room1's right part (x=15..19).
// The corridor row 23 is also blocked at x=14.
// CONCLUSION: the shaft's left wall (col bx-1 = Floor) seals the shaft off from the rooms.
// The shaft is only reachable from... nowhere. It's a sealed column.
// Actually wait — the shaft column x=15 is empty. Can the player enter it from room1's
// right part? Room1 right part x=15..19 — but x=15 IS the shaft. Room1 interior x=15..19
// rows 12..21 was carved by carveRoom, then carveShaft overwrote x=14 (Floor) and x=16 (Ceiling).
// So room1's right part is x=17..19 (x=15 shaft, x=16 ceiling wall). Is x=17..19 reachable?
// From the reachable set: no states with x>=15 except... let me check.
console.log('checking room1 right part');
