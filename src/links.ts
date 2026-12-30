/** Three short holes on the links at Rosses Point, laid on fairways that the map shows: where you play from, where the hole is, and the sand beside it. */
export const HOLES: { tee: [number, number]; pin: [number, number]; sand: [number, number, number][] }[] = [
  { tee: [14770, -38660], pin: [14700, -38775], sand: [[14714, -38766, 4.2], [14688, -38783, 3.4]] },
  { tee: [14740, -38830], pin: [14825, -38915], sand: [[14812, -38911, 4], [14830, -38902, 3.2]] },
  { tee: [14812, -38950], pin: [14788, -39050], sand: [[14800, -39043, 4.4], [14776, -39053, 3.6], [14789, -39034, 2.8]] },
];
export const GREEN = 9.5, FROM = { x: 14652, z: -38402 };
const X0 = 14390, X1 = 15460, Z0 = -39720, Z1 = -38265;
export const inLinks = (x: number, z: number) => x > X0 && x < X1 && z > Z0 && z < Z1;
/** What is underfoot: a green, a tee, sand, or none of them. */
export function lie(x: number, z: number): 'green' | 'tee' | 'sand' | '' { if (!inLinks(x, z)) return ''; for (const h of HOLES) { if (Math.hypot(x - h.pin[0], z - h.pin[1]) < GREEN) return 'green'; if (Math.hypot(x - h.tee[0], z - h.tee[1]) < 3) return 'tee'; for (const s of h.sand) if (Math.hypot(x - s[0], z - s[1]) < s[2]) return 'sand'; } return ''; }
