# Lagu contoh orisinal untuk Alun, disintesis dari nol (tanpa sampel dari luar). Dirilis CC0.
import numpy as np, wave, sys, random
SR = 48000

def note_hz(n):  # n = nomor MIDI
    return 440.0 * 2 ** ((n - 69) / 12)

def env(n, a=0.005, d=0.3, s=0.0, r=0.05, total=None):
    t = np.arange(n) / SR
    e = np.ones(n)
    ai = max(1, int(a * SR))
    e[:ai] = np.linspace(0, 1, ai)
    dec = np.exp(-(t[ai:] - a) / max(d, 1e-3))
    e[ai:] = s + (1 - s) * dec
    ri = min(n, int(r * SR))
    if ri > 1: e[-ri:] *= np.linspace(1, 0, ri)
    return e

def lowpass(x, cut):
    a = np.exp(-2 * np.pi * cut / SR)
    y = np.empty_like(x); acc = 0.0
    # sederhana, cukup cepat untuk sinyal pendek per nada
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y

class Song:
    def __init__(s, bpm, bars, beats=4):
        s.bpm = bpm; s.beat = 60 / bpm; s.len = int((bars * beats * s.beat + 3) * SR)
        s.L = np.zeros(s.len); s.R = np.zeros(s.len)
    def add(s, sig, t, pan=0.0, gain=1.0):
        i = int(t * SR)
        if i >= s.len: return
        sig = sig[: s.len - i] * gain
        s.L[i:i + len(sig)] += sig * (1 - pan) ** 0.5 * 0.85
        s.R[i:i + len(sig)] += sig * (1 + pan) ** 0.5 * 0.85
    def b(s, beats): return beats * s.beat

def epiano(n, dur):
    N = int((dur + 0.6) * SR); t = np.arange(N) / SR; f = note_hz(n)
    x = np.sin(2*np.pi*f*t) + 0.35*np.sin(2*np.pi*2*f*t)*np.exp(-t*3) + 0.15*np.sin(2*np.pi*3.01*f*t)*np.exp(-t*6)
    x *= 1 + 0.08*np.sin(2*np.pi*4.5*t)
    return x * env(N, 0.004, 1.2, 0.0, 0.3) * 0.22

def pad(n, dur):
    N = int((dur + 1.0) * SR); t = np.arange(N) / SR; f = note_hz(n)
    x = sum(np.sin(2*np.pi*f*k*(1+d)*t)/k for k in (1, 2, 3) for d in (-0.003, 0.003))
    e = np.minimum(1, t / 0.8) * np.where(t > dur, np.exp(-(t-dur)/0.5), 1)
    return x * e * 0.05

def bass(n, dur):
    N = int((dur + 0.1) * SR); t = np.arange(N) / SR; f = note_hz(n)
    x = np.sin(2*np.pi*f*t) + 0.25*np.sign(np.sin(2*np.pi*f*t))*np.exp(-t*8)
    return x * env(N, 0.005, 0.6, 0.3, 0.06) * 0.32

def bell(n, dur):
    N = int((dur + 1.5) * SR); t = np.arange(N) / SR; f = note_hz(n)
    m = np.sin(2*np.pi*f*3.5*t) * 2.2*np.exp(-t*2.5)
    x = np.sin(2*np.pi*f*t + m)
    return x * env(N, 0.002, 1.1, 0, 0.3) * 0.2

def lead(n, dur):
    N = int((dur + 0.15) * SR); t = np.arange(N) / SR; f = note_hz(n)
    vib = 1 + 0.004*np.sin(2*np.pi*5.5*t)*np.minimum(1, t/0.3)
    ph = 2*np.pi*np.cumsum(f*vib)/SR
    x = (2/np.pi)*np.arcsin(np.sin(ph)) + 0.2*np.sin(2*ph)
    e = np.minimum(1, t/0.02) * np.where(t > dur, np.exp(-(t-dur)/0.06), 1)
    return x * e * 0.13

def pluck(n, dur):
    N = int((dur + 0.4) * SR); t = np.arange(N) / SR; f = note_hz(n)
    x = sum(np.sin(2*np.pi*f*k*t)*np.exp(-t*(2+k*2.5))/k for k in range(1, 7))
    return x * env(N, 0.002, 0.5, 0, 0.1) * 0.25

def kick():
    N = int(0.4*SR); t = np.arange(N)/SR
    f = 45 + 90*np.exp(-t*30)
    return np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-t*9) * 0.8

rng = np.random.default_rng(7)
def snare():
    N = int(0.25*SR); t = np.arange(N)/SR
    nz = rng.standard_normal(N); nz = nz - lowpass(nz, 1200)
    return (nz*0.5 + 0.4*np.sin(2*np.pi*190*t)) * np.exp(-t*18) * 0.35

def hat(open_=False):
    N = int((0.25 if open_ else 0.06)*SR); t = np.arange(N)/SR
    nz = rng.standard_normal(N); nz = nz - lowpass(nz, 6000)
    return nz * np.exp(-t*(12 if open_ else 60)) * 0.12

def chord_notes(root, kind):
    iv = {'maj7': [0, 4, 7, 11], 'm7': [0, 3, 7, 10], 'maj': [0, 4, 7], 'min': [0, 3, 7], '7': [0, 4, 7, 10], 'sus2': [0, 2, 7]}[kind]
    return [root + i for i in iv]

def melody(scale, bars, beats, seed, low, high, density=0.6, step=0.5):
    r = random.Random(seed)
    notes = []; cur = r.choice([x for x in scale if low <= x <= high])
    t = 0.0
    total = bars * beats
    while t < total:
        if r.random() < density:
            cands = [x for x in scale if low <= x <= high and abs(x - cur) <= 5]
            cur = r.choice(cands) if cands else cur
            d = r.choice([step, step, step*2, step*3]) if t % 4 < 3.5 else step*2
            notes.append((t, cur, d * 0.9))
            t += d
        else:
            t += step
    return notes

def expand_scale(root, steps):
    out = []
    for octv in range(-2, 4):
        for s in steps: out.append(root + 12*octv + s)
    return sorted(out)

def write_wav(path, s, gain_db=-1.0):
    st = np.stack([s.L, s.R], axis=1)
    peak = np.max(np.abs(st)) or 1
    st = st / peak * (10 ** (gain_db/20))
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(3); w.setframerate(SR)
        x = np.clip(st * 8388607, -8388608, 8388607).astype(np.int32)
        b = x.astype('<i4').tobytes()
        # buang byte tertinggi tiap sampel (32 -> 24 bit)
        arr = np.frombuffer(b, dtype=np.uint8).reshape(-1, 4)[:, :3]
        w.writeframes(arr.tobytes())
