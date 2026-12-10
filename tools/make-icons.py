"""Genera los iconos PNG de la app (requiere Pillow). Uso: python3 tools/make-icons.py"""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')
BG = (14, 15, 17)
ACCENT = (111, 140, 255)
PANEL = (30, 32, 36)

def draw(size, maskable=False):
    S = size * 4  # supersampling
    img = Image.new('RGBA', (S, S), BG + (255,))
    d = ImageDraw.Draw(img)
    # zona segura: los iconos "maskable" necesitan el dibujo dentro del 80 % central
    scale = 0.62 if maskable else 0.74
    w = S * scale
    x0 = (S - w) / 2
    bar_h = w * 0.17
    gap = w * 0.105
    total = bar_h * 4 + gap * 3
    y = (S - total) / 2
    lengths = [1.0, 0.82, 0.64, 0.46]  # pila de placas de una máquina
    for i, L in enumerate(lengths):
        color = ACCENT if i == 1 else (70, 74, 82)
        bw = w * L
        d.rounded_rectangle([x0, y, x0 + bw, y + bar_h], radius=bar_h / 2, fill=color)
        y += bar_h + gap
    # guía vertical de la máquina
    gx = x0 + w * 1.0 + w * 0.0
    img = img.resize((size, size), Image.LANCZOS)
    return img

def rounded(img, radius_ratio=0.225):
    size = img.size[0]
    mask = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=int(size * 4 * radius_ratio), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out

os.makedirs(OUT, exist_ok=True)
draw(192).save(os.path.join(OUT, 'icon-192.png'))
draw(512).save(os.path.join(OUT, 'icon-512.png'))
draw(512, maskable=True).save(os.path.join(OUT, 'icon-maskable-512.png'))
draw(180).save(os.path.join(OUT, 'apple-touch-icon.png'))   # iOS aplica sus propias esquinas
rounded(draw(64)).resize((32, 32), Image.LANCZOS).save(os.path.join(OUT, 'favicon-32.png'))
print('Iconos generados en', os.path.abspath(OUT))
