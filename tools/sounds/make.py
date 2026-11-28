"""Locturne's UI sounds, synthesised from scratch (no samples): python3 tools/sounds/make.py.
Writes assets/sounds/<name>.m4a. Quiet, short, soft-edged: a bedroom at 7am, not a slot machine."""
import numpy as np, subprocess, wave, os, tempfile

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'sounds')
rng = np.random.default_rng(7)

def t(sec): return np.arange(int(SR * sec)) / SR
def env(x, attack=0.004, decay=0.2):
    n = len(x); tt = np.arange(n) / SR
    a = np.clip(tt / attack, 0, 1)
    return x * a * np.exp(-tt / decay)
def bell(f, sec, decay):
    tt = t(sec)
    x = np.sin(2*np.pi*f*tt) + 0.35*np.sin(2*np.pi*f*2.01*tt) + 0.12*np.sin(2*np.pi*f*3.02*tt)
    return env(x, 0.003, decay)
def lowpass(x, k):  # moving-average smoothing, k samples
    return np.convolve(x, np.ones(k)/k, mode='same')
def pad(x, sec): return np.concatenate([x, np.zeros(int(SR*sec))])
def mix(*parts):
    n = max(len(p) for p in parts); y = np.zeros(n)
    for p in parts: y[:len(p)] += p
    return y
def at(x, sec): return np.concatenate([np.zeros(int(SR*sec)), x])

def tick():   # a soft wooden tick: a rep, a second, a digit
    tt = t(0.06); x = np.sin(2*np.pi*1800*tt) * np.exp(-tt/0.008) + 0.5*lowpass(rng.standard_normal(len(tt)), 6) * np.exp(-tt/0.004)
    return x * 0.5
def pop():    # a week dot landing: rounder and pitched
    tt = t(0.12); f = 620 + 500*np.exp(-tt/0.02)
    return np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-tt/0.04) * 0.55
def thud():   # the time stamping down
    tt = t(0.35); f = 55 + 110*np.exp(-tt/0.03)
    body = np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-tt/0.11)
    click = lowpass(rng.standard_normal(len(tt)), 12) * np.exp(-tt/0.006) * 0.6
    return (body + click) * 0.9
def chime():  # apps awake / the moon up: two soft bells, a fifth apart
    return mix(bell(880, 1.6, 0.45)*0.35, at(bell(1318.5, 1.6, 0.55)*0.3, 0.11))
def sparkle():  # a new moon: three rising bells
    return mix(bell(1046.5, 1.4, 0.35)*0.25, at(bell(1318.5, 1.4, 0.35)*0.25, 0.09), at(bell(1568, 1.6, 0.5)*0.28, 0.18))
def lock():   # apps going to sleep: a low latch, then a breathy "shh"
    tt = t(0.25); f = 90 + 160*np.exp(-tt/0.015)
    latch = np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-tt/0.06) * 0.7 + lowpass(rng.standard_normal(len(tt)), 4) * np.exp(-tt/0.005) * 0.25
    n = int(SR*0.55); ts = np.arange(n)/SR
    noise = rng.standard_normal(n)
    hiss = (noise - lowpass(noise, 3)) * np.sin(np.pi*np.clip(ts/0.55, 0, 1))**2 * 0.18
    return mix(latch, at(hiss, 0.08))

def write(name, x):
    x = pad(x, 0.03); x = x / max(1e-9, np.abs(x).max()) * 0.8
    # 12 ms fade-out so nothing clicks off
    f = int(SR*0.012); x[-f:] *= np.linspace(1, 0, f)
    pcm = (x * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
        with wave.open(tmp.name, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp.name, '-c:a', 'aac', '-b:a', '96k', os.path.join(OUT, f'{name}.m4a')], check=True)
        os.unlink(tmp.name)

LEVEL = {'tick': 0.5, 'pop': 0.6, 'thud': 1.0, 'chime': 0.75, 'sparkle': 0.7, 'lock': 0.8}
for name, fn in [('tick', tick), ('pop', pop), ('thud', thud), ('chime', chime), ('sparkle', sparkle), ('lock', lock)]:
    x = fn(); x = x / np.abs(x).max() * LEVEL[name]
    write(name, x)
    print(name)

def alarm():
    """Loc's alarm (src/lib/alarm): 28 s, under iOS's 30-second notification limit, so one file works for
    AlarmKit and the older-iPhone notification. A soft four-note phrase on the bells, repeating and
    rising in volume from gentle to firm (melodic alarms read as less grogging: McFarlane 2020)."""
    phrase = [(659.3, 0.0), (784.0, 0.32), (987.8, 0.64), (784.0, 0.96)]
    parts = []
    loops = 14
    for k in range(loops):
        level = 0.25 + 0.75 * (k / (loops - 1))
        start = k * 2.0
        for f, t0 in phrase:
            parts.append(at(bell(f, 1.2, 0.35) * 0.3 * level, start + t0))
    return mix(*parts)[: int(SR * 28)]

def write_caf(name, x):
    x = x / max(1e-9, np.abs(x).max()) * 0.85
    f = int(SR*0.05); x[-f:] *= np.linspace(1, 0, f)
    pcm = (x * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
        with wave.open(tmp.name, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp.name, '-ar', '22050', '-c:a', 'pcm_s16le', '-f', 'caf', os.path.join(OUT, f'{name}.caf')], check=True)
        os.unlink(tmp.name)

write_caf('locturne-alarm', alarm())
print('locturne-alarm')
