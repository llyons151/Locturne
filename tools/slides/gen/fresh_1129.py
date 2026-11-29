"""Four new-format slideshows (2026-11-29), all 1080x1920, app found through someone else, never pitched.

  85 defend-the-scroll   confession that defends the habit (keely_jamess 1.1M remake) → roommate's betrayal
  86 3am-searches        my searches over 3 nights, ending in "locturne sleep" → night 4 shield
  87 lock-screens        lock screen at the same moment 4 nights running; night 4 is the app's bedtime
  88 receipts            receipt for one night of "one more video" vs the roommate's receipt

  python3 -I tools/slides/gen/fresh_1129.py <out-dir>
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
SLIDES = os.path.dirname(HERE)
P = lambda *a: os.path.join(SLIDES, 'photos', *a)
F = lambda w, s: ImageFont.truetype(os.path.join(SLIDES, 'fonts', f'TikTokSans-{w}.ttf'), s)
W, H = 1080, 1920
MONO = '/usr/share/fonts/TTF/DejaVuSansMono.ttf'


def cover(path, dim=1.0):
    im = Image.open(path).convert('RGB')
    s = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    l, t = (im.width - W) // 2, (im.height - H) // 2
    im = im.crop((l, t, l + W, t + H))
    return ImageEnhance.Brightness(im).enhance(dim) if dim != 1 else im


def wrap(d, text, font, maxw):
    out = []
    for para in text.split('\n'):
        line = ''
        for w in para.split(' '):
            t = (line + ' ' + w).strip()
            if d.textlength(t, font=font) <= maxw:
                line = t
            else:
                out.append(line); line = w
        out.append(line)
    return out


def native(im, text, y=0.5, size=50, maxw=860, weight=500):
    """TikTok-native look: small white centred text with a soft neutral shadow."""
    d = ImageDraw.Draw(im)
    f = F(weight, size)
    lines = wrap(d, text, f, maxw)
    lh = size * 1.28
    top = H * y - lh * len(lines) / 2
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    for i, ln in enumerate(lines):
        x = (W - d.textlength(ln, font=f)) / 2
        sd.text((x + 2, top + i * lh + 3), ln, font=f, fill=(0, 0, 0, 200))
    sh = sh.filter(ImageFilter.GaussianBlur(4))
    im.paste(sh, (0, 0), sh)
    for i, ln in enumerate(lines):
        x = (W - d.textlength(ln, font=f)) / 2
        d.text((x, top + i * lh), ln, font=f, fill='white')
    return im


def screen(name, crop=True):
    """App render; crop=True returns the bare screen (no frame), rounded."""
    im = Image.open(P('renders', name)).convert('RGB')
    if crop:
        im = im.crop((40, 30, 862, 1820))
    return im


def phone_on(bg, name, scale=0.62, y=0.56, dim=1.0):
    ph = Image.open(P('renders', name)).convert('RGBA')
    ph = ph.resize((round(ph.width * scale * 1.2), round(ph.height * scale * 1.2)), Image.LANCZOS)
    if dim != 1:
        a = ph.getchannel('A'); ph = ImageEnhance.Brightness(ph.convert('RGB')).enhance(dim).convert('RGBA'); ph.putalpha(a)
    sh = Image.new('RGBA', bg.size, (0, 0, 0, 0))
    x, yy = (W - ph.width) // 2, round(H * y - ph.height / 2)
    ImageDraw.Draw(sh).rounded_rectangle((x + 10, yy + 30, x + ph.width - 10, yy + ph.height + 20), 90, fill=(0, 0, 0, 170))
    sh = sh.filter(ImageFilter.GaussianBlur(30))
    bg.paste(sh, (0, 0), sh)
    bg.paste(ph, (x, yy), ph)
    return bg


# ---------------------------------------------------------------- 85 defend the scroll
def deck85():
    s1 = native(cover(P('dark-closeup-girl2.jpg'), 0.9),
                'i know scrolling until 3am during finals week is ruining my life but it\'s the only part of the day i\'m not thinking about finals',
                y=0.40, size=46)
    s2 = phone_on(cover(P('phone-on-duvet.jpg'), 0.35), '13-shield-night.png', scale=0.55, y=0.60, dim=0.8)
    s2 = native(s2, 'so explain why my roommate put an app on my phone that makes tiktok go to sleep at 11 the week of my 8am final',
                y=0.13, size=46)
    s3 = native(cover(P('hoodie-girl.jpg'), 0.75),
                'it\'s called locturne sleep. i actually slept before my final and i\'ve never been more upset',
                y=0.30, size=46)
    return [s1, s2, s3]


# ---------------------------------------------------------------- 86 3am searches
def search_list(night, time, items):
    im = Image.new('RGB', (W, H), (0, 0, 0))
    d = ImageDraw.Draw(im)
    d.text((70, 60), time, font=F(600, 44), fill='white')
    d.rounded_rectangle((50, 200, W - 50, 320), 60, fill=(38, 38, 40))
    d.ellipse((95, 237, 135, 277), outline=(150, 150, 155), width=5)
    d.line((130, 272, 148, 290), fill=(150, 150, 155), width=6)
    d.text((175, 232), 'Search', font=F(400, 46), fill=(140, 140, 145))
    d.text((70, 400), 'Recent', font=F(700, 50), fill='white')
    d.text((W - 230, 408), 'Clear all', font=F(500, 40), fill=(100, 150, 255))
    y = 520
    for it in items:
        d.ellipse((75, y + 8, 115, y + 48), outline=(120, 120, 125), width=4)   # clock icon
        d.line((95, y + 16, 95, y + 30), fill=(120, 120, 125), width=4)
        d.line((95, y + 30, 106, y + 36), fill=(120, 120, 125), width=4)
        lines = wrap(d, it, F(400, 44), W - 260)
        for i, ln in enumerate(lines):
            d.text((150, y + i * 56), ln, font=F(400, 44), fill=(235, 235, 240))
        d.text((W - 105, y + 2), '↖', font=F(400, 44), fill=(120, 120, 125))
        y += 56 * len(lines) + 70
        d.line((150, y - 35, W - 50, y - 35), fill=(40, 40, 42), width=2)
    return native(im, night, y=0.92, size=46)


def deck86():
    s1 = native(cover(P('moody-selfie.jpg'), 0.8), 'my search history during finals week', y=0.42, size=52)
    s2 = search_list('night 1', '1:47', ['how to study for a final in one night', 'is 4 hours of sleep enough before an exam',
                                          'how to stop scrolling and actually study', 'cats sleeping compilation'])
    s3 = search_list('night 2', '2:31', ['can you fail a final from being too tired', 'how to stay awake during an 8am exam',
                                          'how to delete tiktok until finals are over', 'how many hours until 8am'])
    s4 = search_list('night 3', '12:58', ['app that locks tiktok at night during finals',
                                           'app that locks tiktok until you get out of bed', 'locturne sleep'])
    s5 = phone_on(cover(P('bed-dark-streak.jpg'), 0.35), '13-shield-night.png', scale=0.55, y=0.60, dim=0.85)
    s5 = native(s5, 'night before my last final: asleep by 11:40. the last search worked', y=0.13, size=48)
    return [s1, s2, s3, s4, s5]


# ---------------------------------------------------------------- 87 lock screens
WALL = None


def lock(time, date, notes, label):
    global WALL
    if WALL is None:
        WALL = cover(P('moon-trees.jpg'), 0.55).filter(ImageFilter.GaussianBlur(3))
    im = WALL.copy().convert('RGBA')
    d = ImageDraw.Draw(im)
    tf = F(600, 64)
    d.text(((W - d.textlength(date, font=tf)) / 2, 230), date, font=tf, fill=(235, 235, 245))
    bf = F(700, 290)
    d.text(((W - d.textlength(time, font=bf)) / 2, 290), time, font=bf, fill=(240, 240, 250))
    y = 1060
    for app, txt in notes:
        card = Image.new('RGBA', im.size, (0, 0, 0, 0))
        cd = ImageDraw.Draw(card)
        body = wrap(cd, txt, F(400, 38), W - 300)
        h = 110 + 48 * len(body)
        cd.rounded_rectangle((50, y, W - 50, y + h), 48, fill=(60, 60, 70, 150))
        im = Image.alpha_composite(im, card)
        d = ImageDraw.Draw(im)
        if app == 'Locturne':
            ic = Image.open(P('locturne-icon.png')).convert('RGBA').resize((80, 80), Image.LANCZOS)
            mk = Image.new('L', (80, 80), 0); ImageDraw.Draw(mk).rounded_rectangle((0, 0, 79, 79), 20, fill=255)
            im.paste(ic, (80, y + 30), mk)
        else:
            d.rounded_rectangle((80, y + 30, 160, y + 110), 20, fill=(20, 20, 30))
            d.text((105, y + 42), app[0], font=F(700, 48), fill='white')
        d.text((190, y + 28), app, font=F(600, 40), fill='white')
        d.text((W - 170, y + 30), 'now', font=F(400, 36), fill=(200, 200, 210))
        for i, ln in enumerate(body):
            d.text((190, y + 78 + i * 48), ln, font=F(400, 38), fill=(230, 230, 238))
        y += h + 22
    return native(im.convert('RGB'), label, y=0.80, size=50)


def deck87():
    return [
        lock('1:52', 'Sunday, December 6', [('TikTok', 'You have 12 new videos from people you follow'),
                                             ('Clock', 'Alarm in 5 hours 8 minutes')], 'sunday: "i\'ll study after this"'),
        lock('2:38', 'Monday, December 7', [('Calendar', 'BIO 1306 Final Exam, 8:00 AM'),
                                              ('Clock', 'Alarm in 4 hours 22 minutes')], 'monday: bio final in 5 hours'),
        lock('3:14', 'Tuesday, December 8', [('Screen Time', 'Your screen time was up 41% last week, for an average of 7h 12m a day'),
                                                ('Clock', 'Alarm in 3 hours 46 minutes')], 'tuesday: "ok last one"'),
        lock('10:45', 'Wednesday, December 9', [('Locturne', 'Bedtime in 15 minutes. Then your apps sleep. Then I sleep.')],
             'wednesday, night before my last final: my sister put locturne sleep on my phone'),
    ]


# ---------------------------------------------------------------- 88 receipts
def receipt(title, rows, total, foot, label, crumple=0):
    bg = cover(P('sheets.jpg'), 0.55)
    pw, ph = 760, 1040
    paper = Image.new('RGBA', (pw, ph), (247, 245, 238, 255))
    d = ImageDraw.Draw(paper)
    m = lambda s: ImageFont.truetype(MONO, s)
    cx = lambda t, f: (pw - d.textlength(t, font=f)) / 2
    d.text((cx(title, m(46)), 60), title, font=m(46), fill=(25, 25, 25))
    for i, t in enumerate(['NIGHT BEFORE THE FINAL', 'BED 10:30PM  ASLEEP ' + foot[0]]):
        d.text((cx(t, m(30)), 140 + i * 44), t, font=m(30), fill=(60, 60, 60))
    d.text((40, 250), '-' * 34, font=m(34), fill=(80, 80, 80))
    y = 310
    for name, val in rows:
        d.text((50, y), name, font=m(34), fill=(25, 25, 25))
        d.text((pw - 50 - d.textlength(val, font=m(34)), y), val, font=m(34), fill=(25, 25, 25))
        y += 62
    d.text((40, y), '-' * 34, font=m(34), fill=(80, 80, 80))
    y += 70
    d.text((50, y), 'TOTAL', font=m(44), fill=(10, 10, 10))
    tl = wrap(d, total, m(36), 420)
    for i, ln in enumerate(tl):
        d.text((pw - 50 - d.textlength(ln, font=m(36)), y + 4 + i * 46), ln, font=m(36), fill=(10, 10, 10))
    y += 46 * len(tl) + 60
    for ln in wrap(d, foot[1], m(30), pw - 100):
        d.text((cx(ln, m(30)), y), ln, font=m(30), fill=(70, 70, 70)); y += 42
    # torn bottom edge
    for x in range(0, pw, 24):
        d.polygon([(x, ph), (x + 12, ph - 18), (x + 24, ph)], fill=(0, 0, 0, 0))
    paper = paper.rotate(crumple, resample=Image.BICUBIC, expand=True)
    sh = Image.new('RGBA', bg.size, (0, 0, 0, 0))
    x, yy = (W - paper.width) // 2, 480
    ImageDraw.Draw(sh).rectangle((x + 20, yy + 30, x + paper.width - 10, yy + paper.height + 10), fill=(0, 0, 0, 160))
    sh = sh.filter(ImageFilter.GaussianBlur(25))
    bg.paste(sh, (0, 0), sh)
    bg.paste(paper, (x, yy), paper)
    return native(bg, label, y=0.11, size=46)


def deck88():
    s1 = native(cover(P('hand-phone-blanket.jpg'), 0.7), 'the receipt for "one more video" the night before my final', y=0.42, size=54)
    s2 = receipt('MY PHONE', [('TikTok', '1h 52m'), ('Instagram reels', '47m'), ('"one more video"', 'x41'),
                              ('flashcards studied', '12'), ('checked the time', 'x9'), ('sleep lost', '2h 40m')],
                 'guessing on half the exam', ('2:51AM', 'thank you for scrolling. good luck on your final'),
                 'mine', crumple=-2)
    s3 = receipt('HER PHONE', [('TikTok', 'asleep 11pm'), ('Instagram', 'asleep 11pm'), ('flashcards studied', '140'),
                               ('tried to open tiktok', 'x2'), ('steps to unlock (am)', '200'), ('sleep', '8h 04m')],
                 'awake for the 8am exam', ('11:20PM', 'apps wake up when you get out of bed'),
                 'my roommate\'s. same night, same final. she uses locturne sleep. i hate her', crumple=2)
    return [s1, s2, s3]


DECKS = {'85-defend-the-scroll': deck85, '86-3am-searches': deck86, '87-lock-screens': deck87, '88-receipts': deck88}

if __name__ == '__main__':
    out = sys.argv[1]
    for name, fn in DECKS.items():
        os.makedirs(os.path.join(out, name), exist_ok=True)
        for i, im in enumerate(fn(), 1):
            im.convert('RGB').save(os.path.join(out, name, f'{i:02d}.png'), optimize=True)
        print(name, 'ok')
