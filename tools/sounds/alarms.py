"""The morning alarm's sounds (src/lib/alarm/sounds.ts), synthesised from scratch like the rest:
    uv run --with numpy --with scipy python tools/sounds/alarms.py

Each one is written twice:
- assets/sounds/locturne-alarm[-<id>].caf: the ring itself. 28 s, under iOS's 30-second limit for a
  notification sound, so one file works for AlarmKit and the older-iPhone notification. Every ring
  starts gentle and rises to firm (melodic, rising alarms read as less grogging: McFarlane 2020).
- assets/sounds/alarm_<id>.m4a: a 6-second preview at full level, played when it's picked in the
  Routine (the .caf can't play in the web preview, and its first seconds are the quiet ones).

Moon bells keeps its old file name (locturne-alarm.caf), so rings already set keep their sound.
"""
import os, sys, subprocess, tempfile, wave
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import loc  # Loc's voice (guarded: importing it writes nothing)

SR = loc.SR
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'sounds')
RING_SEC = 28
PREVIEW_SEC = 6
rng = np.random.default_rng(3)


def t(sec):
    return np.arange(int(SR * sec)) / SR


def at(x, sec):
    return np.concatenate([np.zeros(int(SR * sec)), x])


def mix(*parts):
    n = max(len(p) for p in parts)
    y = np.zeros(n)
    for p in parts:
        y[: len(p)] += p
    return y


def bell(f, sec, decay):
    tt = t(sec)
    x = np.sin(2 * np.pi * f * tt) + 0.35 * np.sin(2 * np.pi * f * 2.01 * tt) + 0.12 * np.sin(2 * np.pi * f * 3.02 * tt)
    return x * np.clip(tt / 0.003, 0, 1) * np.exp(-tt / decay)


def marimba(f, sec=0.9):
    tt = t(sec)
    x = np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(2 * np.pi * f * 3.99 * tt) * np.exp(-tt / 0.05)
    return x * np.clip(tt / 0.002, 0, 1) * np.exp(-tt / 0.28)


def beep(f, sec):
    tt = t(sec)
    # A square softened to its first three odd harmonics: a clock radio, not a smoke alarm.
    x = np.sin(2 * np.pi * f * tt) + np.sin(2 * np.pi * 3 * f * tt) / 3 + np.sin(2 * np.pi * 5 * f * tt) / 5
    edge = int(SR * 0.006)
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge:] *= np.linspace(1, 0, edge)
    return x


def whistle(points, sec):
    """A bird's whistle: a pure tone on a pitch curve, with a little warble."""
    n = int(SR * sec)
    f = np.interp(np.linspace(0, 1, n), *zip(*points))
    f = f * (1 + 0.012 * np.sin(2 * np.pi * 38 * np.arange(n) / SR))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR)
    a = np.clip(np.arange(n) / (SR * 0.01), 0, 1) * np.clip((n - np.arange(n)) / (SR * 0.03), 0, 1)
    return x * a


# --- The phrases: each returns one loop, and how long a loop is ----------------------------------

def bells(k):
    """Moon bells: a soft four-note phrase on the bells (Loc's first alarm, 2026-11-28)."""
    phrase = [(659.3, 0.0), (784.0, 0.32), (987.8, 0.64), (784.0, 0.96)]
    return mix(*[at(bell(f, 1.2, 0.35) * 0.3, t0) for f, t0 in phrase]), 2.0


def sunrise(k):
    """Sunrise: a marimba climbing a major chord, a step higher every few loops, like light coming up."""
    lift = 2 ** ((k // 4) * 2 / 12)
    notes = [523.3, 659.3, 784.0, 1046.5, 784.0, 659.3]
    return mix(*[at(marimba(f * lift) * 0.4, i * 0.18) for i, f in enumerate(notes)]), 1.6


def birdsong(k):
    """Birdsong: two birds answering each other, never the same call twice running."""
    r = np.random.default_rng(100 + k)
    calls = []
    t0 = 0.0
    for _ in range(3):
        base = r.uniform(2600, 3400)
        shape = r.integers(3)
        pts = [[(0, base), (1, base * 1.35)], [(0, base * 1.3), (0.5, base), (1, base * 1.2)], [(0, base), (0.3, base * 1.25), (1, base * 0.95)]][shape]
        calls.append(at(whistle(pts, r.uniform(0.09, 0.16)) * 0.35, t0))
        t0 += r.uniform(0.16, 0.24)
    reply = 0.9 + r.uniform(0, 0.2)
    trill = mix(*[at(whistle([(0, 2200), (1, 2500)], 0.05) * 0.3, reply + i * 0.07) for i in range(5)])
    return mix(*calls, trill), 2.0


def loc_alarm(k):
    """Loc: his chitter and his scold, louder and crosser as the ring goes on (tools/sounds/loc.py)."""
    cross = k > 6
    parts = [loc.loc_2() * 0.8, at(loc.loc_1(), 0.35)]
    if cross:
        parts.append(at(loc.loc_5(), 0.7))
    else:
        parts.append(at(loc.loc_up() * 0.8, 0.7))
    x = mix(*parts)
    return x / max(1e-9, np.abs(x).max()) * 0.5, 1.6


def beeper(k):
    """Beeper: the bedside clock's four quick beeps, then a breath."""
    return mix(*[at(beep(1760, 0.08) * 0.22, i * 0.14) for i in range(4)]), 1.0


SOUNDS = {
    'bells': ('locturne-alarm', bells),
    'sunrise': ('locturne-alarm-sunrise', sunrise),
    'birdsong': ('locturne-alarm-birdsong', birdsong),
    'loc': ('locturne-alarm-loc', loc_alarm),
    'beeper': ('locturne-alarm-beeper', beeper),
}


def render(phrase, sec, ramp):
    parts = []
    start, k = 0.0, 0
    while start < sec:
        x, length = phrase(k)
        level = 0.25 + 0.75 * min(1.0, start / (sec * 0.8)) if ramp else 0.9
        parts.append(at(x * level, start))
        start += length
        k += 1
    return mix(*parts)[: int(SR * sec)]


def pcm_wav(x, fade):
    x = x / max(1e-9, np.abs(x).max()) * 0.85
    f = int(SR * fade)
    x[-f:] *= np.linspace(1, 0, f)
    tmp = tempfile.NamedTemporaryFile(suffix='.wav', delete=False)
    with wave.open(tmp.name, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
    return tmp.name


def ffmpeg(src, *args):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, *args], check=True)
    os.unlink(src)


if __name__ == '__main__':
    for id, (file, phrase) in SOUNDS.items():
        ring = render(phrase, RING_SEC, ramp=True)
        ffmpeg(pcm_wav(ring, 0.05), '-ar', '22050', '-c:a', 'pcm_s16le', '-f', 'caf', os.path.join(OUT, f'{file}.caf'))
        preview = render(phrase, PREVIEW_SEC, ramp=False)
        ffmpeg(pcm_wav(preview, 0.4), '-c:a', 'aac', '-b:a', '96k', os.path.join(OUT, f'alarm_{id}.m4a'))
        print(id, file)
