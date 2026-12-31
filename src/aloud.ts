import { save } from './save';
/** Reads what people say out loud, for children who can't read yet, with whatever voice the phone has. */
const S = () => (typeof speechSynthesis === 'undefined' ? null : speechSynthesis);
export const canRead = () => !!S();
let voice: SpeechSynthesisVoice = null;
const pick = () => { const v = S()?.getVoices() || [], by = (l: RegExp) => v.find((q) => l.test(q.lang) && q.localService) || v.find((q) => l.test(q.lang)); voice = by(/^en[-_]IE/i) || by(/^en[-_]GB/i) || by(/^en/i) || null; };
try { pick(); S()?.addEventListener?.('voiceschanged', pick); } catch { /* no voices here */ }
const plain = (t: string) => t.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/km\/h/g, 'kilometres an hour').replace(/[▸★☆×]/g, '').trim();
/** `who` gives each person a pitch of their own. `after` waits its turn instead of breaking in. */
export function read(text: string, who = '', after = false) {
  const s = S(); if (!s || !save.aloud) return; const t = plain(text); if (!t) return; try { if (!after) s.cancel(); if (!voice) pick(); const u = new SpeechSynthesisUtterance(t); u.lang = voice?.lang || 'en-IE'; if (voice) u.voice = voice; let h = 0; for (const c of who) h = (h * 31 + c.charCodeAt(0)) % 97; u.pitch = who ? 0.75 + (h / 97) * 0.6 : 1; u.rate = 0.95; s.speak(u); } catch { /* the phone won't */ }
}
export function quiet() { try { S()?.cancel(); } catch { /* nothing to stop */ } }
/** A phone only lets a page talk once a tap has asked for it, so every start of play asks. */
export function ready() { const s = S(); if (!s || !save.aloud) return; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; s.speak(u); } catch { /* fine */ } }
