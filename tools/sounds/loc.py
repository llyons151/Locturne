"""Loc's voice and the camera/scan sounds, synthesised (no samples, nothing to license):
    uv run --with numpy --with scipy python tools/sounds/loc.py
Writes assets/sounds/<name>.m4a. Loc is a small grumpy raccoon, so his voice is a cartoon of real
raccoon calls: short squeaks, chitters (rapid syllables), a churr/trill (fast flutter), a huff
through the nose, a low growl. A voiced source (harmonics on a pitch curve, with a little jitter)
goes through two or three vowel-like resonances so it sounds like a throat, not a synth.

- loc_1..loc_5: a poke. Played round-robin, never the same one twice in a row.
- loc_burrow: two quick taps send him under the covers: an offended huff and the blanket.
- loc_up: popping back up: a curious rising "prrp?".
- loc_angry: poked too much: a churring growl.
- loc_zoom: the zoomies: claws scrabbling and two excited yips.
- snap: a wake-up photo passes (grass, sun, pet, bed): a soft shutter and a lift.
- beep: the morning code scanned.
- pip: a step milestone (every quarter of the walk).
"""
import numpy as np, os, subprocess, tempfile, wave
from scipy.signal import butter, lfilter, sosfilt

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'sounds')
rng = np.random.default_rng(11)


def t(sec):
    return np.arange(int(SR * sec)) / SR


def curve(points, n):
    """A pitch (or level) curve through (time 0..1, value) points, n samples long."""
    xs, ys = zip(*points)
    return np.interp(np.linspace(0, 1, n), xs, ys)


def voice(sec, f0, harm=14, tilt=1.1, jitter=0.012, breath=0.08):
    """A voiced source: harmonics of a wobbling pitch curve, softer the higher they go."""
    n = int(SR * sec)
    f = f0 if np.ndim(f0) else np.full(n, f0)
    wob = 1 + jitter * np.cumsum(rng.standard_normal(n)) / np.sqrt(n) * 4
    ph = 2 * np.pi * np.cumsum(f * wob) / SR
    x = np.zeros(n)
    for k in range(1, harm + 1):
        if (f.max() * k) > SR / 2.2:
            break
        x += np.sin(k * ph) / k**tilt
    return x + breath * rng.standard_normal(n)


def formants(x, peaks):
    """Resonances (centre Hz, bandwidth Hz, gain) like a small throat's vowels."""
    y = np.zeros_like(x)
    for fc, bw, g in peaks:
        lo, hi = max(40, fc - bw / 2), min(SR / 2.1, fc + bw / 2)
        y += g * sosfilt(butter(2, [lo, hi], 'bandpass', fs=SR, output='sos'), x)
    return y


def env(n, attack=0.01, release=0.05, hold=None):
    tt = np.arange(n) / SR
    sec = n / SR
    a = np.clip(tt / attack, 0, 1)
    r = np.clip((sec - tt) / release, 0, 1)
    return a * r


def band_noise(sec, lo, hi):
    return sosfilt(butter(2, [lo, hi], 'bandpass', fs=SR, output='sos'), rng.standard_normal(int(SR * sec)))


def at(x, sec):
    return np.concatenate([np.zeros(int(SR * sec)), x])


def mix(*parts):
    n = max(len(p) for p in parts)
    y = np.zeros(n)
    for p in parts:
        y[: len(p)] += p
    return y


EE = [(2600, 900, 1.0), (4200, 1400, 0.5), (900, 500, 0.4)]   # squeaky "ee"
EH = [(1300, 700, 1.0), (2900, 1200, 0.6), (650, 400, 0.6)]   # "eh"
UH = [(700, 500, 1.0), (1500, 800, 0.5), (2800, 1200, 0.25)]  # "uh", lower and rounder
MM = [(300, 250, 1.0), (1100, 600, 0.3), (2500, 1000, 0.15)]  # through the nose


def syllable(sec, pts, peaks, attack=0.008, release=0.04, **kw):
    n = int(SR * sec)
    x = formants(voice(sec, curve(pts, n), **kw), peaks)
    return x * env(n, attack, release)


def loc_1():  # "eep!": a startled squeak, up and back down
    return syllable(0.15, [(0, 1300), (0.35, 1950), (1, 1500)], EE, release=0.06)


def loc_2():  # a chitter: four quick "ik"s, each dipping
    parts = []
    for i, base in enumerate([1250, 1350, 1200, 1100]):
        parts.append(at(syllable(0.045, [(0, base * 1.15), (1, base * 0.85)], EE, 0.003, 0.02), i * 0.06))
    return mix(*parts)


def loc_3():  # "mrrrp": a rising trill, the churr fluttering ~28 times a second
    sec = 0.3
    n = int(SR * sec)
    x = syllable(sec, [(0, 650), (0.7, 950), (1, 1050)], UH, 0.02, 0.07)
    flutter = 0.55 + 0.45 * np.sin(2 * np.pi * 28 * t(sec)[:n])
    return x * flutter


def loc_4():  # "hmph": a short nasal grunt, then air out of the nose
    grunt = syllable(0.12, [(0, 360), (1, 260)], MM, 0.01, 0.05, breath=0.15)
    sniff = band_noise(0.18, 1800, 6000) * env(int(SR * 0.18), 0.01, 0.13) * 0.35
    return mix(grunt, at(sniff, 0.08))


def loc_5():  # "eh-eh!": a two-note scold
    a = syllable(0.1, [(0, 1150), (1, 1250)], EH, 0.006, 0.03)
    b = syllable(0.13, [(0, 1050), (1, 820)], EH, 0.006, 0.06)
    return mix(a, at(b, 0.13))


def loc_burrow():  # an offended huff, then the blanket pulled over
    huff = loc_4() * 0.9
    rustle = band_noise(0.45, 400, 3500)
    gate = np.clip(np.abs(sosfilt(butter(1, 18, 'lowpass', fs=SR, output='sos'), rng.standard_normal(len(rustle)))) * 30, 0, 1)
    rustle = rustle * gate * env(len(rustle), 0.05, 0.25) * 0.5
    return mix(huff, at(rustle, 0.16))


def loc_up():  # "prrp?": up out of the covers, curious
    sec = 0.22
    n = int(SR * sec)
    x = syllable(sec, [(0, 800), (0.6, 1000), (1, 1700)], EH, 0.01, 0.05)
    return x * (0.6 + 0.4 * np.sin(2 * np.pi * 34 * t(sec)[:n]))


def loc_angry():  # a churring growl: low, rough, a hiss on the end
    sec = 0.5
    n = int(SR * sec)
    f = curve([(0, 190), (0.5, 230), (1, 170)], n)
    x = formants(voice(sec, f, harm=30, tilt=0.8, jitter=0.04, breath=0.3), UH)
    x *= 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * 38 * t(sec)[:n]))  # the rattle
    x *= env(n, 0.03, 0.12)
    hiss = band_noise(0.3, 3000, 9000) * env(int(SR * 0.3), 0.02, 0.2) * 0.25
    return mix(x, at(hiss, 0.35))


def loc_zoom():  # claws scrabbling across the screen and two yips
    sec = 0.9
    clicks = np.zeros(int(SR * sec))
    tt = 0.0
    while tt < sec - 0.02:
        i = int(tt * SR)
        c = band_noise(0.012, 2000, 7000) * np.exp(-np.arange(int(SR * 0.012)) / (SR * 0.002))
        clicks[i : i + len(c)] += c * rng.uniform(0.4, 1)
        tt += rng.uniform(0.025, 0.05)
    clicks *= env(len(clicks), 0.05, 0.2) * 0.5
    yip = lambda f: syllable(0.08, [(0, f), (0.4, f * 1.35), (1, f * 1.1)], EE, 0.004, 0.03)
    return mix(clicks, at(yip(1500), 0.12), at(yip(1700), 0.45))


def bell(f, sec, decay):
    tt = t(sec)
    x = np.sin(2 * np.pi * f * tt) + 0.35 * np.sin(2 * np.pi * f * 2.01 * tt) + 0.12 * np.sin(2 * np.pi * f * 3.02 * tt)
    return x * np.clip(tt / 0.003, 0, 1) * np.exp(-tt / decay)


def snap():  # a soft shutter, then a little lift: the photo counted
    n = int(SR * 0.05)
    click = band_noise(0.05, 1500, 8000) * np.exp(-np.arange(n) / (SR * 0.006))
    click2 = at(band_noise(0.04, 1000, 6000) * np.exp(-np.arange(int(SR * 0.04)) / (SR * 0.005)) * 0.6, 0.05)
    return mix(click * 0.8, click2, at(bell(988, 0.8, 0.22) * 0.3, 0.1), at(bell(1480, 0.9, 0.3) * 0.28, 0.18))


def beep():  # two soft bips: the code read
    return mix(bell(1760, 0.12, 0.03) * 0.5, at(bell(2350, 0.25, 0.05) * 0.5, 0.09))


def pip():  # a step milestone: one round little note
    return bell(1175, 0.35, 0.09) * 0.6


def write(name, x, level):
    x = np.concatenate([x, np.zeros(int(SR * 0.03))])
    x = sosfilt(butter(2, 70, 'highpass', fs=SR, output='sos'), x)
    x = x / max(1e-9, np.abs(x).max()) * level
    f = int(SR * 0.012)
    x[-f:] *= np.linspace(1, 0, f)
    pcm = (x * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
        with wave.open(tmp.name, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp.name, '-c:a', 'aac', '-b:a', '96k',
                        os.path.join(OUT, f'{name}.m4a')], check=True)
        os.unlink(tmp.name)


SOUNDS = {
    'loc_1': (loc_1, 0.7), 'loc_2': (loc_2, 0.65), 'loc_3': (loc_3, 0.7), 'loc_4': (loc_4, 0.75), 'loc_5': (loc_5, 0.7),
    'loc_burrow': (loc_burrow, 0.75), 'loc_up': (loc_up, 0.6), 'loc_angry': (loc_angry, 0.8), 'loc_zoom': (loc_zoom, 0.7),
    'snap': (snap, 0.7), 'beep': (beep, 0.55), 'pip': (pip, 0.5),
}
if __name__ == '__main__':  # tools/sounds/alarms.py borrows Loc's voice without rewriting these
    for name, (fn, level) in SOUNDS.items():
        write(name, fn(), level)
        print(name)
