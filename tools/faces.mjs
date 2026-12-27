// Takes the portraits on the Clothes page from the running game.
import { open } from './lib.mjs'; import { execFileSync } from 'child_process';
const { b, p } = await open({ w: 300, h: 300, scale: 1 }); await p.evaluate(() => hold(true)); await p.click('#play'); await p.evaluate(() => { D.save.done = ['welcome']; const s = document.createElement('style'); s.textContent = 'body *:not(canvas):not(:has(canvas)){visibility:hidden!important}'; document.head.append(s); D.jump(-14, -41, 2.3); D.sky.hour = 14; });
for (const [i, n] of ['jumper', 'lass', 'shirt', 'tee', 'lad', 'hood'].entries()) {
  await p.evaluate((i) => { D.save.hair = i; D.dress(); step(20, 1 / 30, false); step(1, 1 / 30, true); const a = D.me.yaw + 0.35, y = D.w.floor(D.px, D.pz); D.cam.fov = 22; D.cam.updateProjectionMatrix(); D.cam.position.set(D.px + Math.sin(a) * 1.75, y + 1.62, D.pz + Math.cos(a) * 1.75); D.cam.lookAt(D.px, y + 1.58, D.pz); D.cam.updateMatrixWorld(); D.render(); }, i);
  await p.screenshot({ path: `/tmp/face_${n}.png` });
}
await b.close(); execFileSync('python3', ['-c', `from PIL import Image\nfor n in ('jumper','lass','shirt','tee','lad','hood'): Image.open(f'/tmp/face_{n}.png').convert('RGB').resize((200,200),Image.LANCZOS).save(f'src/shots/face_{n}.webp',quality=82)`]);
