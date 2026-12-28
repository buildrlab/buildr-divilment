import * as THREE from 'three';

/** The faces of the signs at the side of the road, all in one picture: four across and four down. */
export const PLATES = ['30', '40', '50', '60', '80', '100', '120', 'STOP', 'YIELD', 'BUS', 'RED', 'GREEN', 'AMBER', 'BACK', 'ROUND', 'KEEP'];
export function plates() {
  const S = 160, c = document.createElement('canvas'); c.width = c.height = S * 4; const g = c.getContext('2d'), R = S / 2; g.textAlign = 'center'; g.textBaseline = 'middle';
  PLATES.forEach((p, i) => {
    g.save(); g.translate((i % 4) * S + R, Math.floor(i / 4) * S + R); const disc = (r: number, f: string) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }, poly = (n: number, r: number, a: number, f: string) => { g.fillStyle = f; g.beginPath(); for (let k = 0; k < n; k++) g.lineTo(Math.cos(a + (k / n) * 6.28318) * r, Math.sin(a + (k / n) * 6.28318) * r); g.fill(); }, say = (t: string, s: number, f: string, y = 0) => { g.fillStyle = f; g.font = `700 ${s}px Arial, Helvetica, sans-serif`; g.fillText(t, 0, y); };
    if (Number(p)) { disc(R - 2, '#c3121c'); disc(R * 0.78, '#f4f4f0'); say(p, p.length > 2 ? 50 : 66, '#111', -8); say('km/h', 21, '#111', 33); }
    else if (p === 'STOP') { poly(8, R - 1, Math.PI / 8, '#f4f4f0'); poly(8, R - 7, Math.PI / 8, '#c3121c'); say('STOP', 48, '#fff', 3); }
    else if (p === 'YIELD') { poly(3, R * 1.12, Math.PI / 2, '#c3121c'); poly(3, R * 0.72, Math.PI / 2, '#f4f4f0'); say('YIELD', 24, '#111', -13); }
    else if (p === 'BUS') { g.fillStyle = '#f2c21a'; g.fillRect(-R, -R, S, S); g.fillStyle = '#17324f'; g.fillRect(-R + 6, -R + 6, S - 12, S - 12); say('BUS', 44, '#fff', -22); say('STAD', 34, '#f2c21a', 24); }
    else if (p === 'BACK') disc(R, '#8f9599');
    else if (p === 'ROUND' || p === 'KEEP') { disc(R - 2, '#f4f4f0'); disc(R * 0.9, '#1f4f9c'); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 13; const arrow = (x: number, y: number, a: number) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(20, 0); g.lineTo(-10, -20); g.lineTo(-10, 20); g.fill(); g.restore(); }; if (p === 'KEEP') { g.beginPath(); g.moveTo(26, -32); g.lineTo(-16, 18); g.stroke(); arrow(-22, 26, 2.27); } else for (let k = 0; k < 3; k++) { const a = k * 2.0944; g.beginPath(); g.arc(0, 0, 36, a + 0.5, a + 1.7); g.stroke(); arrow(Math.cos(a + 0.4) * 36, Math.sin(a + 0.4) * 36, a + 0.4 - Math.PI / 2); } }
    else { g.fillStyle = '#101214'; g.fillRect(-R, -R, S, S); const at = { RED: 0, AMBER: 1, GREEN: 2 }[p]; ['#ff2a1c', '#ffae1a', '#2dff8a'].forEach((f, k) => { g.fillStyle = k === at ? f : ['#2a0c0a', '#2a1e08', '#0a2416'][k]; g.beginPath(); g.arc(0, (k - 1) * 50, 21, 0, 7); g.fill(); }); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Where one face lies in the picture, as u0, v0, u1, v1. */
export function plateAt(p: string) { const i = PLATES.indexOf(p), x = i % 4, y = Math.floor(i / 4), e = 0.004; return [x / 4 + e, 1 - (y + 1) / 4 + e, (x + 1) / 4 - e, 1 - y / 4 - e]; }
/** Traffic lights change by the clock: the two ways across a junction take turns. */
export function lightNow(time: number, phase: number) { const t = (time + (phase ? 16 : 0)) % 32; return t < 13 ? 'GREEN' : t < 15 ? 'AMBER' : 'RED'; }
