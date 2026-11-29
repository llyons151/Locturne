"""The morning alarm's sounds (src/lib/alarm/sounds.ts), synthesised from scratch like the rest:
    uv run --with numpy --with scipy python tools/sounds/alarms.py [id ...]

Loud on purpose (user 2026-11-29: "insane, super loud crazy alarms"): every ring is at full level
from the first second, no gentle rise, and driven into a soft clipper so it's as loud as a
file can be without crackling.

Each one is written twice:
- assets/sounds/locturne-alarm-<id>.caf: the ring itself. 28 s, under iOS's 30-second limit for a
  notification sound, so one file works for AlarmKit and the older-iPhone notification.
- assets/sounds/alarm_<id>.m4a: a 6-second preview, played when it's picked (onboarding, Routine).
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

def strike(f, sec, decay):
    """One hit on a steel bell: inharmonic partials, so it clangs instead of singing."""
    tt = t(sec)
    x = sum(a * np.sin(2 * np.pi * f * m * tt) for m, a in [(1, 1), (2.76, 0.7), (5.4, 0.5), (8.93, 0.35)])
    return x * np.clip(tt / 0.001, 0, 1) * np.exp(-tt / decay)


def buzz(f_curve, sec, harm=8):
    """A siren's horn: a bright tone (odd and even harmonics) following a pitch curve."""
    n = int(SR * sec)
    f = np.interp(np.linspace(0, 1, n), *zip(*f_curve))
    ph = 2 * np.pi * np.cumsum(f) / SR
    return sum(np.sin(h * ph) / h for h in range(1, harm + 1))


def square(f, sec):
    """A hard square wave: the harshest, loudest-sounding tone there is."""
    tt = t(sec)
    x = np.sign(np.sin(2 * np.pi * f * tt))
    edge = int(SR * 0.002)
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge:] *= np.linspace(1, 0, edge)
    return x


def firebell(k):
    """Fire bell: a school fire bell's hammer, about 18 hits a second, never stopping."""
    hits = [at(strike(1050, 0.2, 0.05) * (0.85 + 0.15 * (i % 2)), i / 18) for i in range(18)]
    return mix(*hits), 1.0


def siren(k):
    """Air raid: two sirens a hair apart, winding up, holding, winding down."""
    up = [(0, 380), (0.45, 1150), (0.6, 1150), (1, 420)]
    a = buzz(up, 3.0)
    b = buzz([(x, f * 1.03) for x, f in up], 3.0)
    return (a + b) * 0.5, 3.0


def caralarm(k):
    """Car alarm: whoop, warble, honk, chirp, one after another, like the real thing cycling."""
    mode = k % 4
    if mode == 0:  # whoops
        return mix(*[at(buzz([(0, 600), (1, 1900)], 0.22, 5), i * 0.25) for i in range(8)]), 2.0
    if mode == 1:  # warble
        return mix(*[at(square(950 if i % 2 else 1450, 0.06), i * 0.06) for i in range(33)]), 2.0
    if mode == 2:  # honk
        return mix(*[at(buzz([(0, 420), (1, 420)], 0.16, 10), i * 0.25) for i in range(8)]), 2.0
    return mix(*[at(square(2300, 0.03), i * 0.05) for i in range(40)]), 2.0  # chirps


def loc_alarm(k):
    """Loc, furious: his scold and growl, sped up and stacked, over a beeper he's slapping."""
    scold = loc.loc_5()
    up = scold[::2] if k % 2 else scold  # every other loop an octave higher, faster
    beeps = mix(*[at(square(2600, 0.07) * 0.5, 0.9 + i * 0.12) for i in range(5)])
    x = mix(up, at(loc.loc_angry(), 0.35), at(loc.loc_1(), 0.6), at(scold, 0.75), beeps)
    return x / max(1e-9, np.abs(x).max()), 1.6


def panic(k):
    """Panic beeper: bursts of piercing beeps, two pitches fighting, barely a breath between."""
    burst = [at(square(3100 if i % 2 else 3500, 0.05), i * 0.075) for i in range(8)]
    return mix(*burst), 0.75


# --- The absurd ones (docs/reports/Viral absurd alarm sounds.md, 2026-11-29) -------------------

def organ(f, sec):
    """A church organ: 16', 8', 4' and a 2 2/3' mixture, each rank a hair out of tune with the next."""
    tt = t(sec)
    x = np.zeros_like(tt)
    for mult, amp in [(0.5, 0.6), (1, 1.0), (2, 0.7), (3, 0.35), (4, 0.3), (6, 0.12)]:
        for det in (-0.0015, 0.0015):
            x += amp * (np.sin(2 * np.pi * f * mult * (1 + det) * tt) + 0.3 * np.sin(4 * np.pi * f * mult * (1 + det) * tt))
    # Pipes speak with a little chiff and hold, then stop with a short release.
    a = np.clip(tt / 0.035, 0, 1) * np.clip((sec - tt) / 0.06, 0, 1)
    chiff = rng.standard_normal(len(tt)) * np.exp(-tt / 0.02) * 0.4
    return (x + chiff) * a


def hall(x, sec=2.2, wet=0.45):
    """A cathedral: the dry sound plus a long, dark tail."""
    from scipy.signal import fftconvolve
    n = int(SR * sec)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / (SR * sec / 5))
    ir = np.convolve(ir, np.ones(8) / 8, mode='same')  # darker
    tail = fftconvolve(x, ir)[: len(x) + n]
    return mix(x, tail / max(1e-9, np.abs(tail).max()) * wet * np.abs(x).max())


N = lambda name: 440 * 2 ** ({'C#': -8, 'D': -7, 'E': -5, 'F': -4, 'G': -2, 'A': 0, 'Bb': 1}[name[:-1]] / 12 + int(name[-1]) - 4)


def dracula(k):
    """Dracula rising: Toccata and Fugue in D minor's opening (Bach, public domain), on a cathedral
    organ, in octaves. The mordent and run high, again an octave down, then the low D under the
    diminished chord climbing up and landing on D minor."""
    notes = []
    tt = 0.0
    for octv in (5, 4):
        for name, dur in [('A', 0.11), ('G', 0.11), ('A', 1.25), (None, 0.25), ('G', 0.13), ('F', 0.13), ('E', 0.13),
                          ('D', 0.13), ('C#', 0.75), ('D', 1.5), (None, 0.35)]:
            if name:
                f = N(f'{name}{octv}')
                notes.append(at(organ(f, dur + 0.05) + organ(f / 2, dur + 0.05), tt))
            tt += dur
    # Low D pedal, the diminished seventh rolling up over it, then D minor, held.
    notes.append(at(organ(N('D2'), 4.2) * 1.2, tt))
    for i, name in enumerate(['C#3', 'E3', 'G3', 'Bb3', 'C#4', 'E4', 'G4', 'Bb4']):
        notes.append(at(organ(N(name), 2.2 - i * 0.12), tt + i * 0.12))
    for name in ['D3', 'F3', 'A3', 'D4', 'F4', 'A4', 'D5']:
        notes.append(at(organ(N(name), 1.9), tt + 2.3))
    tt += 4.6
    return hall(mix(*notes)), tt


DIVA_AH = [(950, 350, 1.0), (1400, 450, 0.55), (2900, 600, 0.35), (3300, 500, 0.3)]  # an open soprano "ah"


def diva(k):
    """Opera diva: one huge "AAAH" per breath, each a step higher, the last one a shriek; vibrato
    wide and slow, a gasp between."""
    pitches = [523, 659, 784, 1047, 1319]
    f0 = pitches[k % len(pitches)]
    sec = 3.6 if k % len(pitches) < 4 else 4.4
    n = int(SR * sec)
    tt = np.arange(n) / SR
    vib = 1 + 0.03 * np.sin(2 * np.pi * 5.6 * tt) * np.clip(tt / 0.6, 0, 1)
    scoop = np.interp(tt, [0, 0.18, sec], [0.94, 1.0, 1.02])  # slides up into the note and leans sharp
    x = loc.formants(loc.voice(sec, f0 * vib * scoop, harm=12, tilt=0.9, jitter=0.004, breath=0.03), DIVA_AH)
    x = x * np.clip(tt / 0.08, 0, 1) * np.clip((sec - tt) / 0.12, 0, 1) * np.interp(tt, [0, sec], [0.75, 1.0])
    gasp = loc.band_noise(0.3, 1500, 7000) * loc.env(int(SR * 0.3), 0.08, 0.12) * 0.15
    return mix(x, at(gasp, sec + 0.05)), sec + 0.4


def crow():
    """A rooster: cock-a-doodle-DOOOO, rough and nasal."""
    parts, tt = [], 0.0
    for pts, sec, gap in [([(0, 620), (1, 760)], 0.16, 0.05), ([(0, 700), (1, 640)], 0.12, 0.04),
                          ([(0, 820), (1, 900)], 0.2, 0.06), ([(0, 950), (0.25, 1150), (0.8, 1050), (1, 700)], 0.95, 0)]:
        n = int(SR * sec)
        v = loc.voice(sec, loc.curve(pts, n), harm=18, tilt=0.7, jitter=0.03, breath=0.25)
        v = v * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 75 * np.arange(n) / SR)))  # the rasp
        parts.append(at(loc.formants(v, [(1100, 600, 1.0), (2400, 900, 0.7), (3600, 1000, 0.3)]) * loc.env(n, 0.01, 0.06), tt))
        tt += sec + gap
    return mix(*parts), tt


def airhorn(sec):
    """A stadium air horn: three detuned brassy reeds."""
    x = sum(buzz([(0, f), (1, f)], sec, 12) for f in (466, 470, 588))
    edge = int(SR * 0.015)
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge:] *= np.linspace(1, 0, edge)
    return x


def barnyard(k):
    """Barnyard: a rooster, then the air horn answering him: BWAAA, bwa-bwa, BWAAAAA."""
    c, cl = crow()
    horn = mix(at(airhorn(0.55), 0), at(airhorn(0.14), 0.7), at(airhorn(0.14), 0.9), at(airhorn(0.9), 1.1))
    return mix(c * 0.8, at(horn * 0.5, cl + 0.15)), cl + 2.25


def wakey_sweet(sec):
    """Wakey wakey's opening: a music box lullaby and Loc cooing, soft. Then he loses it."""
    notes = [784, 659, 784, 659, 698, 784, 880, 784]
    box = mix(*[at(bell(f * 2, 1.2, 0.35), i * 0.4) for i, f in enumerate(notes * 3)])[: int(SR * sec)]
    coos = mix(*[at(loc.loc_3() * 0.5, 0.3 + i * 1.6) for i in range(int(sec / 1.6))], at(loc.loc_up() * 0.6, 1.0))
    x = mix(box * 0.5, coos)[: int(SR * sec)]
    return x / max(1e-9, np.abs(x).max()) * 0.32


def wakey(sec):
    """Wakey wakey: Loc sweet for a few seconds, an offended "hmph", then Loc, furious, to the end."""
    soft = 6.5 if sec > 10 else 1.1
    sweet = wakey_sweet(soft)
    snap = loc.loc_4() / max(1e-9, np.abs(loc.loc_4()).max()) * 0.6
    head = mix(sweet, at(snap, soft - 0.25))
    return np.concatenate([head, render(loc_alarm, sec - len(head) / SR)])[: int(SR * sec)]


SOUNDS = {
    'firebell': ('locturne-alarm-firebell', firebell),
    'siren': ('locturne-alarm-siren', siren),
    'caralarm': ('locturne-alarm-caralarm', caralarm),
    'loc': ('locturne-alarm-loc', loc_alarm),
    'panic': ('locturne-alarm-panic', panic),
    'dracula': ('locturne-alarm-dracula', dracula, 2.6),  # a little less drive: an organ, not a fuzz pedal
    'wakey': ('locturne-alarm-wakey', None, wakey),  # renders itself: quiet, then loud
    'diva': ('locturne-alarm-diva', diva, 2.0),
    'barnyard': ('locturne-alarm-barnyard', barnyard),
}

DRIVE = 3.0


def ring(entry, sec):
    """An entry's ring: a looped phrase (with its own drive, if it has one), or one that renders itself."""
    _, phrase, *rest = entry
    if phrase is None:
        return rest[0](sec)
    return render(phrase, sec, *rest)


def render(phrase, sec, drive=DRIVE):
    parts = []
    start, k = 0.0, 0
    while start < sec:
        x, length = phrase(k)
        parts.append(at(x / max(1e-9, np.abs(x).max()), start))
        start += length
        k += 1
    x = mix(*parts)[: int(SR * sec)]
    # Full level from the start, then a soft clipper: loud, dense, no digital crackle.
    x = x / max(1e-9, np.abs(x).max())
    return np.tanh(drive * x) / np.tanh(drive)


def pcm_wav(x, fade):
    x = x / max(1e-9, np.abs(x).max()) * 0.98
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
    only = sys.argv[1:]
    for id, entry in SOUNDS.items():
        if only and id not in only:
            continue
        file = entry[0]
        full = ring(entry, RING_SEC)
        ffmpeg(pcm_wav(full, 0.05), '-ar', '22050', '-c:a', 'pcm_s16le', '-f', 'caf', os.path.join(OUT, f'{file}.caf'))
        preview = ring(entry, PREVIEW_SEC)
        ffmpeg(pcm_wav(preview, 0.2), '-c:a', 'aac', '-b:a', '128k', os.path.join(OUT, f'alarm_{id}.m4a'))
        print(id, file)
