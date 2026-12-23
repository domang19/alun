import sys, numpy as np
sys.path.insert(0, '/home/claude/alun-synth')
from synth import *
OUT = sys.argv[1]

def drums(s, bars, pattern, start_bar=0, end_bar=None, swing=0.0):
    end_bar = end_bar or bars
    for bar in range(start_bar, end_bar):
        for ev, beats in pattern.items():
            for bt in beats:
                sw = swing if (bt * 2) % 2 == 1 else 0
                t = s.b(bar * 4 + bt + sw)
                if ev == 'k': s.add(kick(), t, 0, 1.0)
                elif ev == 's': s.add(snare(), t, 0.05, 1.0)
                elif ev == 'h': s.add(hat(), t, 0.3, 1.0)
                elif ev == 'o': s.add(hat(True), t, -0.3, 1.0)

# 1. Senja di Teras (lo-fi, dengan lirik)
def senja():
    s = Song(78, 24)
    prog = [(53, 'maj7'), (52, 'm7'), (50, 'm7'), (48, 'maj7')]
    for bar in range(24):
        r, k = prog[bar % 4]
        for bt, d in ((0, 1.5), (1.5, 2.4)):
            for n in chord_notes(r + 12, k): s.add(epiano(n, s.b(d)), s.b(bar*4 + bt + 0.02), -0.2)
        s.add(bass(r - 12, s.b(1.4)), s.b(bar*4), 0); s.add(bass(r - 12 + 7, s.b(0.9)), s.b(bar*4 + 2.5), 0)
    drums(s, 24, {'k': [0, 2.5], 's': [1, 3], 'h': [0, .5, 1, 1.5, 2, 2.5, 3, 3.5]}, 2, 22, swing=0.08)
    for (t, n, d) in melody(expand_scale(60, [0, 2, 4, 7, 9]), 16, 4, 11, 67, 81, 0.55):
        s.add(lead(n, s.b(d)), s.b(16 + t), 0.15)
    N = s.len; cr = np.zeros(N); idx = rng.integers(0, N, 900); cr[idx] = rng.uniform(-0.25, 0.25, 900)
    s.L += cr + rng.standard_normal(N) * 0.004; s.R += cr + rng.standard_normal(N) * 0.004
    return s

# 2. Pagi di Ubud (lonceng pentatonik)
def ubud():
    s = Song(96, 28)
    sc = expand_scale(62, [0, 2, 5, 7, 9])
    for bar in range(28):
        s.add(pad(50, s.b(4)), s.b(bar*4), 0, 1.0); s.add(pad(57, s.b(4)), s.b(bar*4), 0, 0.8)
        for i, n in enumerate([62, 69, 67, 74]):
            if bar >= 2: s.add(pluck(n, s.b(0.5)), s.b(bar*4 + i), -0.35 if i % 2 else 0.35, 0.8)
    for (t, n, d) in melody(sc, 22, 4, 23, 69, 86, 0.75, 0.5):
        s.add(bell(n, s.b(d)), s.b(16 + t - 12), 0.2)
    drums(s, 28, {'k': [0, 2], 'h': [1, 3]}, 6, 26)
    return s

# 3. Lari Pagi (upbeat)
def lari():
    s = Song(124, 36)
    prog = [(57, 'min'), (53, 'maj'), (48, 'maj'), (55, 'maj')]
    for bar in range(36):
        r, k = prog[bar % 4]
        ch = chord_notes(r, k)
        for i in range(8):
            s.add(pluck(ch[i % 3] + 12 * (1 + (i // 3) % 2), s.b(0.4)), s.b(bar*4 + i*0.5), 0.3 if i % 2 else -0.3, 0.7)
        if bar >= 4:
            for i in range(8): s.add(bass(r - 12 + (12 if i % 2 else 0), s.b(0.4)), s.b(bar*4 + i*0.5))
        for n in ch: s.add(pad(n + 12, s.b(4)), s.b(bar*4), 0, 0.6)
    drums(s, 36, {'k': [0, 1, 2, 3], 's': [1, 3], 'h': [.5, 1.5, 2.5, 3.5], 'o': [3.5]}, 4, 34)
    for (t, n, d) in melody(expand_scale(57, [0, 2, 3, 5, 7, 8, 10]), 16, 4, 5, 69, 84, 0.65):
        s.add(lead(n, s.b(d)), s.b(64 + t), 0.1)
        s.add(lead(n, s.b(d)), s.b(64 + t + 0.75), -0.4, 0.3)
    return s

# 4. Hujan Pelan (ambient, untuk FLAC 24-bit)
def hujan():
    s = Song(64, 16)
    prog = [(48, 'maj7'), (45, 'm7'), (41, 'maj7'), (43, 'sus2')]
    for bar in range(16):
        r, k = prog[bar % 4]
        for n in chord_notes(r + 12, k): s.add(pad(n, s.b(4)), s.b(bar*4), 0, 1.3)
        s.add(bass(r - 12, s.b(3.5)), s.b(bar*4), 0, 0.6)
    for (t, n, d) in melody(expand_scale(60, [0, 2, 4, 7, 9]), 12, 4, 31, 72, 88, 0.35, 1.0):
        s.add(bell(n, s.b(d)), s.b(8 + t), 0.3 if n % 2 else -0.3, 0.8)
    N = s.len; rain = rng.standard_normal(N) * 0.03
    k = np.ones(40) / 40; rain = np.convolve(rain, k, mode='same') * 3
    s.L += rain; s.R += np.roll(rain, 777)
    return s

# 5. Lampu Kota (synth malam, untuk ALAC)
def kota():
    s = Song(100, 26)
    prog = [(52, 'min'), (48, 'maj'), (55, 'maj'), (50, 'maj')]
    for bar in range(26):
        r, k = prog[bar % 4]
        ch = chord_notes(r + 12, k)
        for n in ch: s.add(pad(n, s.b(4)), s.b(bar*4), 0, 1.1)
        for i in range(16): s.add(pluck(ch[i % 3] + 12, s.b(0.2)), s.b(bar*4 + i*0.25), 0.4 if i % 2 else -0.4, 0.45)
        if bar >= 2: s.add(bass(r - 12, s.b(1.8)), s.b(bar*4)); s.add(bass(r - 12, s.b(1.8)), s.b(bar*4 + 2))
    drums(s, 26, {'k': [0, 2], 's': [1, 3], 'h': [0, .5, 1, 1.5, 2, 2.5, 3, 3.5]}, 4, 24)
    for (t, n, d) in melody(expand_scale(52, [0, 2, 3, 5, 7, 8, 10]), 12, 4, 17, 64, 79, 0.5):
        s.add(lead(n, s.b(d)), s.b(32 + t), 0)
    return s

for name, fn in [('senja', senja), ('ubud', ubud), ('lari', lari), ('hujan', hujan), ('kota', kota)]:
    s = fn(); write_wav(f'{OUT}/{name}.wav', s); print(name, round(s.len / SR, 1), 's')
