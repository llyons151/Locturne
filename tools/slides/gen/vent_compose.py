"""Compose the 'growing up on a screen' vent slideshow (remake of a 300K-view yellowfont/vent post).

Landscape 4:3 dark grainy photo, one line of white TikTok Sans centred a little above the middle, soft neutral shadow,
then degraded (downscale round-trip + JPEG) so it reads as a reposted phone photo, not a render.

  python3 tools/slides/gen/vent_compose.py <out-dir>
Photos come from .cache/gen/vt01..vt14/out.png; vt14 gets the Locturne shield pasted onto its phone screen first
(screen corners in SCREEN below, set by eye per generated photo).
"""
import os, sys, io, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
SLIDES = os.path.dirname(HERE)
GEN = os.path.join(SLIDES, '.cache', 'gen')
FONT = os.path.join(SLIDES, 'fonts', 'TikTokSans-600.ttf')
W, H = 1180, 885

LINES = [
    'growing up on a screen',
    'the quarantine worsening\nyour addiction',
    'your parents complaining\nabout your screentime but\nalso not doing anything',
    'going nowhere without\nyour phone and a power-\nbank',
    'the internet teaching you\nbasic hygiene',
    'daily screentime being\natleast 10h on schooldays',
    'seeing horrible things as a\nchild',
    'TikTok at 8\ndiscord at 9',
    'the internet having a\nbigger impact on you than\nyour own parents',
    'skipping social events just\nto be on a screen',
    'ruining your physical\nhealth with your\nscreentime',
    '“its not a real addiction. u\ncan stop whenever u\nwant.”',
    'your phone being the only\ndistraction that keeps u\ngoing',
    'finally letting an app put\nmy phone to sleep at night\n(locturne sleep)',
]
# vertical centre of the text block, as a fraction of height (matches each original slide)
Y = [0.50, 0.42, 0.42, 0.45, 0.42, 0.43, 0.42, 0.44, 0.50, 0.50, 0.40, 0.50, 0.50, 0.635]
# vt14: phone-screen corners (TL, TR, BR, BL) in the cropped 1180x885 frame; None = no paste
SCREEN = [(426, 86), (747, 83), (756, 779), (429, 781)]


def cover(im):
    im = im.convert('RGB')
    s = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    l, t = (im.width - W) // 2, (im.height - H) // 2
    return im.crop((l, t, l + W, t + H))


def paste_screen(im, quad):
    shot = Image.open(os.path.join(SLIDES, 'photos', 'renders', '13-shield-night.png')).convert('RGB')
    shot = shot.crop((40, 30, 862, 1820))       # screen area inside the frame render
    shot = ImageEnhance.Brightness(shot).enhance(0.62)
    shot = shot.convert('RGBA')
    rm = Image.new('L', shot.size, 0)
    ImageDraw.Draw(rm).rounded_rectangle((0, 0, shot.width - 1, shot.height - 1), radius=110, fill=255)
    shot.putalpha(rm)
    # perspective: map quad in the photo to the screenshot rectangle
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = quad
    sw, sh = shot.size
    src = [(0, 0), (sw, 0), (sw, sh), (0, sh)]
    dst = [(x0, y0), (x1, y1), (x2, y2), (x3, y3)]
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        B += [u, v]
    coeffs = np.linalg.solve(np.array(A, float), np.array(B, float))
    warped = shot.transform(im.size, Image.PERSPECTIVE, tuple(coeffs), Image.BICUBIC)
    mask = warped.getchannel('A').filter(ImageFilter.GaussianBlur(1.2))
    warped = warped.convert('RGB').filter(ImageFilter.GaussianBlur(1.0))
    im.paste(warped, (0, 0), mask)
    return im


def degrade(im, seed):
    im = ImageEnhance.Color(im).enhance(0.8)
    a = np.asarray(im).astype(np.float32)
    rng = np.random.default_rng(seed)
    a += rng.normal(0, 7, a.shape[:2])[..., None]
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    small = im.resize((W * 2 // 3, H * 2 // 3), Image.BILINEAR)
    buf = io.BytesIO(); small.save(buf, 'JPEG', quality=55); buf.seek(0)
    return Image.open(buf).convert('RGB').resize((W, H), Image.BICUBIC)


def text(im, s, yc):
    f = ImageFont.truetype(FONT, 56)
    lines = s.split('\n')
    lh = 66
    top = yc * H - lh * len(lines) / 2
    shadow = Image.new('RGBA', im.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    for i, ln in enumerate(lines):
        w = sd.textlength(ln, font=f)
        sd.text(((W - w) / 2 + 1, top + i * lh + 2), ln, font=f, fill=(0, 0, 0, 150))
    shadow = shadow.filter(ImageFilter.GaussianBlur(3))
    im = Image.alpha_composite(im.convert('RGBA'), shadow)
    d = ImageDraw.Draw(im)
    for i, ln in enumerate(lines):
        w = d.textlength(ln, font=f)
        d.text(((W - w) / 2, top + i * lh), ln, font=f, fill=(255, 255, 255, 255))
    return im.convert('RGB')


def main(out):
    os.makedirs(out, exist_ok=True)
    for i, line in enumerate(LINES):
        n = i + 1
        im = cover(Image.open(os.path.join(GEN, f'vt{n:02d}', 'out.png')))
        if n == 14 and SCREEN:
            im = paste_screen(im, SCREEN)
        im = degrade(im, n)
        im = text(im, line, Y[i])
        im.save(os.path.join(out, f'{n:02d}.jpg'), 'JPEG', quality=88)
        print('wrote', n)


if __name__ == '__main__':
    main(sys.argv[1])
