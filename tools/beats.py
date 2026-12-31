#!/usr/bin/env python3
"""Writes src/tunes.json: when the notes that fall on the beat are heard in the first tune of three of the recordings that band.py made.

A note is [seconds, pitch, 1 if it comes between two beats]. The sums must match `render` in band.py.
"""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = open(os.path.join(HERE, 'band.py')).read()
G = {'re': re, 'PC': {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}}; exec(SRC[SRC.index('def bars_of'):SRC.index('class Mix')], G)
D = {t['name']: t for t in json.load(open(os.path.join(HERE, 'tunes', 'tunes.json')))['T']}
OUT = {}
for name, tune, unit, style in (('polkas', 'The Rakes of Mallow', .150, 'polka'), ('jigs', 'The Kesh', .170, 'jig'), ('reels', 'The Star of Munster', .142, 'reel')):
    notes, chords, total, bar = G['bars_of'](D[tune]); pulse = 3 if style == 'jig' else 4; e0 = 2 * bar; got = []
    def warp(e):
        n = 3 if style == 'jig' else 2; b = e // n * n; f = e - b
        if style == 'jig': k = [0, 1.12, 1.98, 3]; i = min(2, int(f)); f = k[i] + (f - i) * (k[i + 1] - k[i])
        elif style == 'reel': f = f * 1.08 if f <= 1 else 1.08 + (f - 1) * .92
        return (b + f) * unit
    for at, long, pitch in notes:
        on = abs(at % pulse) < .01; half = style != 'jig' and abs(at % pulse - 2) < .01 and int(at // bar) % 4 == 3 and at % bar < pulse
        if on or half: got.append([round(warp(at + e0), 3), pitch, int(half)])
    OUT[name] = {'notes': got, 'end': round(warp(e0 + total), 2)}; print(name, len(got), sum(n[2] for n in got), got[:3], OUT[name]['end'], min(b[0] - a[0] for a, b in zip(got, got[1:])))
json.dump(OUT, open(os.path.join(HERE, '..', 'src', 'tunes.json'), 'w'), separators=(',', ':'))
