#!/usr/bin/env python3
"""Plays the old tunes on recorded instruments and writes src/music/*.mp3.

band.py <instruments folder> <tunes.json> [track ...]
The instruments are the tonejs-instrument-*-mp3 packages from npm (Nicholaus Brosowsky's collection, CC BY 3.0), unpacked.
"""
import json, os, re, subprocess, sys
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt
SR = 44100
INST, TUNEFILE = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'music')
D = json.load(open(TUNEFILE)); TUNES = {t['name']: t for t in D['T']}; CHORDS = D['C']
rng = np.random.default_rng(7)
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def filt(x, kind, f, order=2): return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)

class Bank:
    """One instrument: a handful of recorded notes, each evened out and trimmed to where the sound starts."""
    def __init__(s, name, lo=0, hi=127):
        s.n = {}; d = [q for q in sorted(os.listdir(INST)) if name in q and os.path.isdir(os.path.join(INST, q))][0]; d = os.path.join(INST, d, 'package')
        for f in os.listdir(d):
            m = re.match(r'([A-G])(s?)(\d)\.mp3$', f)
            if not m: continue
            k = 12 * (int(m[3]) + 1) + PC[m[1]] + (1 if m[2] else 0)
            if not lo <= k <= hi: continue
            x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(d, f), '-t', '7', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32)
            e = np.sqrt(np.convolve(x * x, np.ones(441) / 441, 'same')); st = int(np.argmax(e > e.max() * 0.12)); x = x[max(0, st - 220):]
            s.n[k] = x / (np.sqrt(np.mean(x[: SR] ** 2)) + 1e-6) * 0.12
    def read(s, m, start, n):
        """n samples of pitch m, from `start` seconds into the recorded note."""
        k = min(s.n, key=lambda q: abs(q - m) + (0.3 if q < m else 0)); x = s.n[k]; r = 2 ** ((m - k) / 12)
        p = start * SR + np.arange(n) * r; return np.interp(p, np.arange(len(x)), x, right=0.0)

def bars_of(t):
    """The tune as a list of (start, length, pitch) in eighths, with the chord of each bar."""
    out, chords, at = [], [], 0.0; blen = None
    for part in t['parts']:
        B = part['bars'].split('|'); C = part['chords'].split()
        for _ in range(2 if part['twice'] else 1):
            for b, c in zip(B, C):
                s0 = at; tri = 0
                for m in re.finditer(r"(\(3)?([=_^]?)([A-Ga-gz])([,']*)(\d*)(/*)(\d*)", b):
                    if m[1]: tri = 3
                    L = float(m[5] or 1); L = L / (2 ** len(m[6]) if not m[7] else float(m[7])) if m[6] else L
                    if tri: L *= 2 / 3; tri -= 1
                    n = m[3]
                    if n != 'z':
                        U = n.upper(); p = 60 + PC[U] + (12 if n.islower() else 0) + 12 * m[4].count("'") - 12 * m[4].count(',')
                        p += {'=': 0, '_': -1, '^': 1}.get(m[2], 1 if U in t['sharps'] else 0); out.append((at, L, p))
                    at += L
                blen = blen or at - s0; at = s0 + blen; chords.append((s0, blen, c.split('/')))
    return out, chords, at, blen

class Mix:
    def __init__(s, secs): s.n = int((secs + 4) * SR); s.d = np.zeros((2, s.n)); s.w = np.zeros((2, s.n))
    def put(s, x, t, pan=0.0, g=1.0, wet=0.25):
        i = int(t * SR)
        if i < 0: x = x[-i:]; i = 0
        x = x[: max(0, s.n - i)] * g; a = (pan + 1) * np.pi / 4
        for ch, k in ((0, np.cos(a)), (1, np.sin(a))): s.d[ch, i:i + len(x)] += x * k; s.w[ch, i:i + len(x)] += x * k * wet
    def done(s):
        n = int(1.5 * SR); t = np.arange(n) / SR; out = []
        for ch in range(2):
            ir = rng.normal(size=n) * np.exp(-t * 5.2); ir = filt(filt(ir, 'low', 5200), 'high', 250); ir[: int(0.012 * SR)] *= 0.2
            for k in range(7): ir[int((0.009 + 0.0067 * k + 0.002 * ch * (k % 3)) * SR)] += 6 * 0.75 ** k
            out.append(s.d[ch] + fftconvolve(s.w[ch], ir / np.sqrt(np.sum(ir ** 2)), 'full')[: s.n] * 0.9)
        return np.array(out)

def melody(mix, bank, notes, tm, who, g, pan, wet, up=0, bow=True, orn=1.0, swing=None, slow=False):
    """One player. Slurs some notes together, leans on the beat, and puts in cuts and rolls."""
    late = 0.006 if who == 'flute' else 0.0; prev_end = -1; run = 0
    for i, (at, L, p) in enumerate(notes):
        t0 = tm(at) + late + rng.normal(0, 0.004); t1 = tm(at + L) + late; d = t1 - t0; beat = abs((at / swing) % 1) < 0.02 if swing else False
        same = i and notes[i - 1][2] == p; slur = prev_end > t0 - 0.03 and run < (3 if not slow else 5) and not beat and not same and rng.random() < 0.72; run = run + 1 if slur else 0
        v = g * (1.18 if beat else 0.92 + 0.1 * rng.random()); m = p + up; cents = rng.normal(0, 0.035)
        pieces = [(t0, d, m)]
        if L >= 3 and not slow and rng.random() < 0.6 * orn: a = d / 3; pieces = [(t0, a, m), (t0 + a, 0.045, m + 2), (t0 + a + 0.045, a - 0.045, m), (t0 + 2 * a, 0.045, m - (1 if (m % 12) in (0, 7, 5) else 2)), (t0 + 2 * a + 0.045, a - 0.045, m)]
        elif (beat or same) and rng.random() < (0.3 if not slow else 0.22) * orn: c = 0.038 if not slow else 0.07; pieces = [(t0, c, m + (3 if (m % 12) in (4, 9, 11) else 2)), (t0 + c, d - c, m)]
        for j, (a, q, mm) in enumerate(pieces):
            last = j == len(pieces) - 1; hold = q + (0.05 if last and not slow else 0.09 if last else 0.012); n = int(hold * SR); soft = slur or j > 0
            x = bank.read(mm + cents, (0.35 + rng.random() * 0.25) if soft else (0.045 if not slow else 0.0), n)
            if slow and q > 0.7:
                tt = np.arange(n) / SR; dep = np.clip((tt - 0.3) / 0.5, 0, 1); x = x * (1 + 0.05 * dep * np.sin(2 * np.pi * 5.1 * tt)); x = x * (0.82 + 0.3 * np.sin(np.pi * np.clip(tt / hold, 0, 1)))
            A = int((0.012 if soft else 0.007 if not slow else 0.03) * SR); R = min(n - A - 1, int((0.03 if not slow else 0.1) * SR)); e = np.ones(n); e[:A] = np.linspace(0, 1, A)
            if R > 0: e[-R:] = np.linspace(1, 0, R) ** 1.3
            mix.put(x * e, a, pan, v * (0.7 if 0 < j < len(pieces) - 1 and q < 0.06 else 1), wet)
        prev_end = t1

def pluck(mix, bank, m, t, d, g, pan, wet):
    n = int(min(d, 3.5) * SR); x = bank.read(m, 0, n); R = min(n // 2, int(0.12 * SR)); x[-R:] *= np.linspace(1, 0, R); mix.put(x, t, pan, g, wet)
def bod(mix, t, g, deep=True):
    n = int(0.32 * SR); tt = np.arange(n) / SR; f = (88 if deep else 122) * (1 + 0.35 * np.exp(-tt * 38)); ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) * np.exp(-tt * (13 if deep else 20)) + 0.35 * np.sin(ph * 1.59) * np.exp(-tt * 24) + 0.2 * np.sin(ph * 2.14) * np.exp(-tt * 32)
    k = filt(rng.normal(size=n), 'band', [500, 2600]) * np.exp(-tt * 110) * 0.7; mix.put((x + k) * np.minimum(1, tt * 900), t + rng.normal(0, 0.003), 0.12, g * 0.33, 0.16)
def kit(mix, t, what, g):
    n = int(0.4 * SR); tt = np.arange(n) / SR; w = rng.normal(size=n)
    if what == 'k': x = np.sin(2 * np.pi * np.cumsum(48 + 110 * np.exp(-tt * 45)) / SR) * np.exp(-tt * 9) + filt(w, 'low', 3000) * np.exp(-tt * 180) * 0.3; mix.put(x, t, 0, g * 0.5, 0.05)
    elif what == 's': x = filt(w, 'band', [900, 7500]) * np.exp(-tt * 17) * 0.55 + np.sin(2 * np.pi * 190 * tt) * np.exp(-tt * 26) * 0.6; mix.put(x, t, 0.03, g * 0.3, 0.3)
    else: x = filt(w, 'high', 7000) * np.exp(-tt * (55 if what == 'h' else 14)); mix.put(x, t, -0.25, g * 0.1, 0.12)

def strum(mix, B, ch, t, d, g, up=False, wet=0.16):
    bass, *tones = CHORDS[ch]; V = [bass if bass >= 40 else bass + 12] + tones + [tones[0] + 12]
    V = V[::-1][:4] if up else V
    for i, m in enumerate(V): pluck(mix, B['guitar'], m, t + i * (0.007 if not up else 0.005) + rng.normal(0, 0.002), d, g * (0.62 if i else 0.85) * (0.9 + 0.2 * rng.random()), -0.35, wet)

def render(name, tunes, unit, style):
    B = BANKS; T = [bars_of(TUNES[t]) for t, _ in tunes]; intro = 2 if style != 'air' else 1; bl = T[0][3]
    swing = style == 'hornpipe'
    def warp(e):  # eighths to seconds, with the lilt
        b = np.floor(e / 2) * 2; f = e - b
        if swing: f = f * 1.28 if f <= 1 else 1.28 + (f - 1) * 0.72
        elif style == 'reel': f = f * 1.08 if f <= 1 else 1.08 + (f - 1) * 0.92
        elif style == 'jig': b = np.floor(e / 3) * 3; f = e - b; k = [0, 1.12, 1.98, 3]; i = min(2, int(f)); f = k[i] + (f - i) * (k[i + 1] - k[i]); return (b + f) * unit
        return (b + f) * unit
    total = intro * bl + sum(x[2] * n for x, (_, n) in zip(T, tunes)); mix = Mix(warp(total) + 3); pulse = 3 if style == 'jig' else 4 if style != 'air' else bl / (3 if bl % 6 == 0 and bl <= 6 else 2)
    ch0 = T[0][1][0][2][0]; e0 = intro * bl; pas = 0; allp = sum(n for _, n in tunes)
    def back(ch, at, L, lvl, fill):
        half = L / len(ch)
        for ci, c in enumerate(ch):
            a = at + ci * half
            if style == 'air':
                k = int(round(half)); bass, *tn = CHORDS[c]; seq = [bass, tn[0], tn[1], tn[2], tn[1], tn[0], tn[1], tn[2]]
                for i in range(k): pluck(mix, B['guitar'], seq[i % 8] + (12 if seq[i % 8] < 40 else 0), warp(a + i) + rng.normal(0, 0.006), 2.2, (0.62 if i == 0 else 0.4) * lvl, -0.2, 0.3)
                pluck(mix, B['contrabass'], bass if bass < 48 else bass - 12, warp(a), unit * half * 0.95, 0.34 * lvl, 0.1, 0.15); continue
            step = 1; pat = {'jig': [1, 0, .5, .8, 0, .55], 'reel': [1, 0, .5, .45, .85, 0, .55, .5], 'hornpipe': [1, 0, .6, .4, .85, 0, .6, .45], 'polka': [.9, 0, .75, .4] * 2}[style if style != 'rock' else 'reel']
            for i in range(int(half)):
                q = pat[(i + int(ci * half)) % len(pat)]
                if q: strum(mix, B, c, warp(a + i), 0.55 if q < 1 else 0.9, q * 0.5 * lvl, up=i % 2 == 1 and style != 'jig' or style == 'jig' and i % 3 == 2)
            bass = CHORDS[c][0]; bass = bass if bass < 46 else bass - 12
            for i in range(0, int(half), int(pulse)): pluck(mix, B['contrabass'], bass if i % (2 * pulse) == 0 else bass + (7 if bass + 7 < 50 else -5), warp(a + i), unit * pulse * 0.92, 0.6 * lvl * fill, 0.05, 0.08)
    def drums(at, L, lvl, bar):
        if style == 'rock':
            for i in range(int(L)):
                if i in (0, 5): kit(mix, warp(at + i), 'k', lvl)
                if i in (2, 6): kit(mix, warp(at + i), 's', lvl * (1 if i == 6 else .9))
                kit(mix, warp(at + i), 'h' if i % 4 != 2 else 'o', lvl * (1 if i % 2 == 0 else .55))
            if bar % 8 == 7:
                for i in (5, 6, 6.5, 7, 7.5): kit(mix, warp(at + i), 's', lvl * (.4 + i * .08))
        P = {'jig': [1, .28, .5, .78, .28, .55], 'polka': [.95, .25, .7, .4] * 2}.get(style, [1, .25, .5, .4, .8, .25, .55, .45])
        for i in range(int(L)):
            v = P[i % len(P)] * (0.85 + 0.25 * rng.random())
            if bar % 8 == 7 and i >= L / 2: v = max(v, .7)
            bod(mix, warp(at + i), v * lvl * (0.55 if style == 'rock' else 1), P[i % len(P)] > .6)
    for b in range(intro): back([ch0], b * bl, bl, 0.9, 0.0 if b == 0 else 1.0); (style != 'air' and b == intro - 1) and drums(b * bl, bl, 0.35, 0)
    for (ns, cs, ln, _), (tn, times) in zip(T, tunes):
        for _ in range(times):
            half = len(cs) // 2; sw = pulse if style != 'air' else bl
            shift = [(a + e0, L, p) for a, L, p in ns]; one = [n for n in shift if n[0] < e0 + cs[half][0]]; two = [n for n in shift if n[0] >= e0 + cs[half][0]]
            if style == 'air':
                melody(mix, B['violin'], one, warp, 'fiddle', .9, .12, .5, slow=True, swing=sw); melody(mix, B['flute'], two if allp > 0 and pas == 0 and times > 1 else [], warp, 'flute', .75, -.15, .5, slow=True, swing=sw)
                melody(mix, B['violin'], two, warp, 'fiddle', .9 if times == 1 or pas else .35, .12, .5, slow=True, swing=sw)
            else:
                melody(mix, B['violin'], shift, warp, 'fiddle', 1.0, .22, .3, swing=sw)
                if pas == 0: melody(mix, B['flute'], two, warp, 'flute', .5, -.25, .32, swing=sw)
                else: melody(mix, B['flute'], shift, warp, 'flute', .62, -.25, .32, swing=sw); melody(mix, B['violin'], shift, warp, 'fiddle', .55, -.02, .4, swing=sw, orn=.5)
            for i, (a, L, c) in enumerate(cs):
                back(c, a + e0, L, 1.0, 0.8 if pas == 0 and i < half else 1.0)
                if style != 'air' and (pas or i >= len(cs) // 4): drums(a + e0, L, 0.6 if pas == 0 and i < half else 0.9, i)
                if style == 'air' and (pas or i >= half):  # a quiet drone underneath
                    n = int((warp(L + 1)) * SR); k = CHORDS[c[0]][1:3]; e = np.minimum(1, np.minimum(np.arange(n) / (0.35 * SR), (n - np.arange(n)) / (0.35 * SR)))
                    for m in k: mix.put(B['harmonium'].read(m, 0.6, n) * e, warp(a + e0), .3, .13, .5)
            e0 += ln; pas += 1
    end = warp(e0); last = T[-1][1][-1][2][-1]
    if style == 'air': strum(mix, B, last, end + 0.05, 3.2, .5, wet=.4)
    else:
        strum(mix, B, last, end, 2.6, .7); bod(mix, end, 1.0); home = T[-1][0][-1][2]
        if style == 'rock': kit(mix, end, 'k', 1); kit(mix, end, 'o', 1.6)
        x = B['violin'].read(home, .045, int(1.3 * SR)); x *= np.minimum(1, (len(x) - np.arange(len(x))) / (.7 * SR)); mix.put(x, end, .2, .8, .4)
    y = mix.done()[:, : int((end + 3.6) * SR)]; y = np.array([filt(c, 'high', 38) for c in y]); y /= np.percentile(np.abs(y), 99.7) / 0.62; y = np.tanh(y); os.makedirs(OUT, exist_ok=True)
    f = os.path.join(OUT, name + '.mp3'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'loudnorm=I=-15:TP=-1.5:LRA=9', '-ar', str(SR), '-b:a', '96k', f], input=y.T.astype(np.float32).tobytes(), check=True)
    print(name, round(end + 3.6), 's', os.path.getsize(f) // 1024, 'KB')

TRACKS = {
    'jigs': ([('The Kesh', 1), ("The Connaughtman's Rambles", 2)], 0.170, 'jig'),
    'reels': ([('The Star of Munster', 1), ('The Merry Blacksmith', 2)], 0.142, 'reel'),
    'hornpipes': ([('The Boys of Bluehill', 1), ('Off to California', 1)], 0.176, 'hornpipe'),
    'polkas': ([('The Rakes of Mallow', 2), ('The Rose Tree', 2)], 0.150, 'polka'),
    'maggie': ([('Drowsy Maggie', 2), ('The Wind that Shakes the Barley', 2)], 0.139, 'rock'),
    'sibheag': ([('Sí Bheag, Sí Mhór', 1)], 0.31, 'air'),
    'southwind': ([('The South Wind', 1)], 0.29, 'air'),
}
if __name__ == '__main__':
    BANKS = {'violin': Bank('violin', 55, 93), 'flute': Bank('flute', 60, 96), 'guitar': Bank('guitar', 40, 74), 'contrabass': Bank('contrabass', 28, 55), 'harmonium': Bank('harmonium', 48, 76)}
    for k in sys.argv[3:] or TRACKS: render(k, *TRACKS[k])
