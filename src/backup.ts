import { fresh, keep, save, Save } from './save';
/** Progress as a small text file, to keep or to take to another phone or computer. */
const MARK = 'divilment', MOST = 200000;
export const pack = () => JSON.stringify({ game: MARK, made: new Date().toISOString().slice(0, 10), save });
/** Reads a copy back, taking only what the game knows and only in the shape it expects. Null when it isn't one of ours. */
export function unpack(text: string): Save | null {
  if (text.length > MOST) return null; let q: any; try { q = JSON.parse(text); } catch { return null; } if (!q || q.game !== MARK || !q.save || typeof q.save !== 'object') return null; const o: any = fresh(), F: any = fresh();
  for (const k of Object.keys(F)) { const v = q.save[k], f = F[k]; if (v === undefined || v === null || typeof v !== typeof f || Array.isArray(v) !== Array.isArray(f)) continue; if (typeof v === 'number' && !Number.isFinite(v)) continue; if (Array.isArray(v)) { const kind = k === 'balls' || k === 'jumps' ? 'number' : 'string'; o[k] = v.filter((e: any) => typeof e === kind && (kind === 'number' ? Number.isFinite(e) : /^[\w .’'-]{0,40}$/.test(e))); } else if (typeof v === 'object') { const m: any = {}; for (const [a, b] of Object.entries(v)) if (typeof b === 'number' && Number.isFinite(b) && /^[\w-]{1,40}$/.test(a)) m[a] = b; o[k] = m; } else if (typeof v === 'string') { if (/^[\w-]{0,40}$/.test(v)) o[k] = v; } else o[k] = v; }
  return o;
}
export async function send(): Promise<'sent' | 'saved' | ''> {
  const file = new File([pack()], 'divilment-progress.txt', { type: 'text/plain' }), nav = navigator as any; if (nav.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) { try { await nav.share({ files: [file], title: 'Divilment' }); return 'sent'; } catch (e) { if ((e as Error).name === 'AbortError') return ''; } }
  const u = URL.createObjectURL(file), a = document.createElement('a'); a.href = u; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return 'saved';
}
export function use(s: Save) { Object.assign(save, s); keep(); }
