// Looks at what is really under a finger: every button that can be seen must be the thing a tap would hit, and nothing unseen may cover the screen.
import { open } from './lib.mjs';
const { b, p, errs } = await open({ w: 844, h: 390, touch: true, scale: 1 }); let bad = 0;
const look = async (name) => { const r = await p.evaluate(() => {
  const out = [], seen = (e) => { for (let q = e; q && q !== document.documentElement; q = q.parentElement) { const s = getComputedStyle(q); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; } return true; };
  const n = { buttons: 0 }; for (const e of document.querySelectorAll('button,[role=button],.btn,input,select')) { const q = e.getBoundingClientRect(); if (q.width < 4 || q.height < 4 || !seen(e)) continue; const x = q.x + q.width / 2, y = q.y + q.height / 2; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; if (getComputedStyle(e).pointerEvents === 'none') continue; n.buttons++; const t = document.elementFromPoint(x, y), over = t && t.closest('#page.on,#talk.on'); if (over && seen(over) && !over.contains(e)) { n.buttons--; continue; } /* a card that can be seen is meant to be answered first */ if (!t || !(e.contains(t) || t.contains(e) && t.tagName === 'LABEL')) out.push((e.id || e.textContent.trim().slice(0, 20)) + ' covered by ' + (t ? t.tagName + '#' + t.id + '.' + t.className : 'nothing')); }
  for (let x = 40; x < innerWidth; x += 90) for (let y = 40; y < innerHeight; y += 70) { const t = document.elementFromPoint(x, y); if (t && t.tagName !== 'CANVAS' && !seen(t)) out.push('unseen ' + t.tagName + '#' + t.id + '.' + t.className + ' at ' + x + ',' + y); }
  return { n: n.buttons, out: [...new Set(out)] }; }); if (r.out.length) bad++; console.log(r.out.length ? 'BAD ' : 'ok  ', name, r.n + ' buttons', r.out.slice(0, 5).join(' | ')); };
const wait = (n) => p.waitForTimeout(n), run = (f, a) => p.evaluate(f, a);
await look('title'); await p.tap('#play'); await wait(900); await look('after Play'); await run(() => hold(true));
const talk = async (tag) => { for (let i = 0; i < 14 && await run(() => !!D.missions.talking); i++) { if (!i) await look(tag + ': talking'); await p.touchscreen.tap(300, 120); await run(() => step(20, 1 / 60, false)); await wait(60); } if (await run(() => !!D.missions.talking)) { bad++; console.log('BAD ', tag, 'talk does not end by tapping'); } };
await run(() => step(60, 1 / 60, true)); await talk('start'); await look('on foot');
const later = async (n = 200) => { await wait(700); await run((n) => step(n, 1 / 60, true), n); await wait(300); };
for (const id of ['chips', 'hens', 'raid']) {
  const go = () => run((id) => { const m = D.missions; m.quit(); D.busy = false; D.save.done = ['welcome', 'hens', 'mow', 'chips', 'rustlers'].filter((q) => q !== id); m.begin(m.jobs.find((q) => q.id === id)); step(30, 1 / 60, true); }, id);
  await go(); await talk(id); await later(); await look(id + ': under way'); if (!(await run(() => !!D.missions.run))) { bad++; console.log('BAD ', id, 'did not start'); continue; }
  await run(() => { D.missions.lose('Not this time'); step(30, 1 / 60, true); }); await later(); await look(id + ': lost'); await wait(1500); await look(id + ': try again?'); if (!(await run(() => !!document.getElementById('nah')))) { bad++; console.log('BAD ', id, 'no card after losing'); } else await p.tap('#nah'); await later(300); await look(id + ': after losing');
  await go(); await talk(id); await later(); await run(() => { const r = D.missions.run; r.i = r.steps.length - 1; r.steps[r.i].done = true; step(30, 1 / 60, true); }); await later(); await look(id + ': won'); await talk(id + ': thanks'); await later(400); await look(id + ': after winning'); if (await run(() => D.busy)) { bad++; console.log('BAD ', id, 'the player cannot move afterwards'); }
}
await run(() => { D.caught?.(); step(20, 1 / 60, true); }); await wait(3800); await run(() => step(300, 1 / 60, true)); await look('after being caught');
await run(() => { const c = D.call('hatch'); D.enter(c, true); step(30, 1 / 60, true); }); await look('driving');
console.log(bad ? bad + ' faults' : 'nothing covers anything', errs.slice(0, 3)); await b.close(); process.exit(bad ? 1 : 0);
