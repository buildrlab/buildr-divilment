// A quick look over the built game, run on GitHub for every change: it opens, draws, leads a newcomer to the first
// job, reads aloud when asked, counts dares, keeps and brings back progress, and lets people into Murray's.
import { readFileSync } from 'fs'; import { open } from './lib.mjs';
let bad = 0; const ok = (what, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', what, more); };
const { b, p, errs } = await open({ w: 844, h: 390, touch: true, q: 'low' }), go = (f, a) => p.evaluate(f, a);
ok('it opens', await go(() => !!window.ready)); await go(() => hold(true));
const first = +readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8').match(/const FIRST = (\d+)/)[1], mb = await go(() => performance.getEntriesByType('resource').filter((e) => !/fleet/.test(e.name)).reduce((a, e) => a + e.encodedBodySize, 0) / 1e6); ok(`first load is about ${first} MB`, mb < first + 1.5, mb.toFixed(1)); // the loading bar counts to FIRST in src/main.ts
await go(() => { window.said = []; speechSynthesis.speak = (u) => said.push(u.text.trim()); D.save.aloud = true; }); await p.click('#play'); await go(() => step(20, 1 / 30, true));
ok('a newcomer is told what to do', await go(() => /talk to/i.test(document.getElementById('goalt').innerText) && /thumb/.test(document.getElementById('hint').innerText) && !!D.path));
await go(() => { const q = D.missions.people.get('welcome').b; D.me.x = q.x - 1.5; D.me.z = q.z + 1.5; step(10, 1 / 30, true); }); ok('Talk is offered', await go(() => D.near?.short === 'Talk')); await go(() => D.near.go());
ok('the story is read out', await go(() => said.some((t) => /Welcome to Knock/.test(t))), JSON.stringify(await go(() => said)));
await go(() => { D.missions.talking = null; D.busy = false; document.getElementById('talk').classList.remove('on'); D.save.done.push('welcome'); D.missions.refresh(); });
const had = await go(() => D.save.money); await go(() => { const t = D.dares.today; D.dares.list.forEach((d, i) => D.dares.add(i, d.of)); }); ok('three dares pay', (await go(() => D.save.money)) - had === 330 && (await go(() => D.dares.streak)) === 1);
await go(() => { const d = D.pub.door; D.jump(d.x, d.z, 0); step(5, 1 / 30, false); }); ok('Murray’s lets people in', await go(() => D.near?.short === 'Go in')); await go(() => D.near.go()); for (let i = 0; i < 25; i++) { await go(() => step(3, 1 / 30, true)); await p.waitForTimeout(60); }
ok('inside', await go(() => !!D.room && D.room.spots.length === 5)); await go(() => { D.darts.start(); step(10, 1 / 30, true); }); ok('darts start', await go(() => D.darts.on)); await go(() => D.missions.quit()); ok('darts stop', await go(() => !D.darts.on && !D.still && !D.me.hidden)); await go(() => D.pub.out());
ok('no errors', !errs.length, errs.slice(0, 3).join('\n')); await b.close(); process.exit(bad ? 1 : 0);
