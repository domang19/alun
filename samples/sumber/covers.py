from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, random, sys
OUT = sys.argv[1]
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def grad(c1, c2, S=600):
    g = Image.linear_gradient('L').resize((S * 3 // 2, S * 3 // 2)).rotate(-35).crop((S // 4, S // 4, S // 4 + S, S // 4 + S))
    return Image.composite(Image.new('RGB', (S, S), c2), Image.new('RGB', (S, S), c1), g)
def text(img, title, sub):
    d = ImageDraw.Draw(img)
    d.text((40, 470), title, font=ImageFont.truetype(F, 52), fill=(255, 255, 255))
    d.text((42, 535), sub, font=ImageFont.truetype(F, 24), fill=(255, 255, 255, 200))
def senja():
    im = grad((255, 150, 90), (90, 40, 110)); d = ImageDraw.Draw(im)
    d.ellipse([200, 140, 400, 340], fill=(255, 210, 120))
    d.rectangle([0, 300, 600, 600], fill=(60, 30, 80))
    for i in range(7): d.line([(0, 320 + i * 18), (600, 320 + i * 18)], fill=(255, 190, 120), width=3 - i // 3)
    text(im, 'Senja di Teras', 'Alun Studio'); return im
def ubud():
    im = grad((40, 120, 90), (10, 50, 60)); d = ImageDraw.Draw(im)
    for i in range(5):
        x = 80 + i * 105; d.ellipse([x, 220 - (i % 2) * 30, x + 80, 300 - (i % 2) * 30], outline=(230, 200, 120), width=8)
    d.ellipse([440, 60, 520, 140], fill=(255, 230, 160))
    text(im, 'Pagi di Ubud', 'Alun Studio'); return im
def lari():
    im = grad((255, 90, 80), (255, 190, 60)); d = ImageDraw.Draw(im)
    for i in range(9): d.line([(-100 + i * 90, 420), (100 + i * 90, 60)], fill=(255, 255, 255), width=10)
    text(im, 'Lari Pagi', 'Alun Studio'); return im
def hujan():
    im = grad((70, 90, 130), (20, 25, 45)); d = ImageDraw.Draw(im); r = random.Random(3)
    for _ in range(140):
        x, y = r.randint(0, 600), r.randint(0, 440); d.line([(x, y), (x - 8, y + 30)], fill=(170, 200, 255), width=2)
    text(im, 'Hujan Pelan', 'Alun Studio · Hi-Res'); return im
def kota():
    im = grad((40, 20, 90), (230, 60, 140)); d = ImageDraw.Draw(im); r = random.Random(5)
    x = 0
    while x < 600:
        w = r.randint(40, 90); h = r.randint(120, 330)
        d.rectangle([x, 440 - h, x + w - 6, 440], fill=(25, 15, 50))
        for wy in range(440 - h + 15, 430, 26):
            for wx in range(x + 8, x + w - 14, 18):
                if r.random() < 0.5: d.rectangle([wx, wy, wx + 8, wy + 12], fill=(255, 210, 120))
        x += w
    text(im, 'Lampu Kota', 'Alun Studio'); return im
for n, f in [('senja', senja), ('ubud', ubud), ('lari', lari), ('hujan', hujan), ('kota', kota)]:
    f().save(f'{OUT}/{n}.jpg', quality=86)
