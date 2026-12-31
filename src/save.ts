/** What is kept between visits. Everything still works if the browser won't keep anything. */
export type Save = { done: string[]; money: number; balls: number[]; jumps: number[]; look: number; /** the number on the jersey */ num: number; hair: number; skin: number; vehicles: string[]; towns: string[]; lifts: number; music: number; fx: number; station: number; quality: string; easy: boolean; best: Record<string, number>; seen: string[]; clothes: string[]; hat: string; arms: string[]; arm: string; shells: number; /** stories read out loud */ aloud: boolean; /** bigger words on the screen */ bigw: boolean; /** walking with the right thumb, buttons on the left */ lefty: boolean };
const KEY = 'divilment.1';
export const fresh = (): Save => ({ done: [], money: 0, balls: [], jumps: [], look: 0, num: 8, hair: 0, skin: 0, vehicles: ['hatch'], towns: [], lifts: 0, music: 1, fx: 1, station: 0, quality: '', easy: true, best: {}, seen: [], clothes: ['0', '1'], hat: '', arms: ['fists', 'hurl'], arm: 'hurl', shells: 0, aloud: false, bigw: false, lefty: false });
export const save: Save = fresh();
try { const s = localStorage.getItem(KEY); if (s) Object.assign(save, JSON.parse(s)); } catch {}
export function keep() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} }
export function wipe() { Object.assign(save, fresh()); keep(); }
