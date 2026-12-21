#!/usr/bin/env python3
# The phone app's icon and splash screen, made from Aluma's own logo (aluma/img/aluma-logo.webp) on every build
# (build-apps.sh), so a new Capacitor project never ships Capacitor's default icon. (21.12: the icon had been set by
# hand in an old build folder that was lost – the next build showed the default icon.)
# Usage: python3 make-icons.py <the Capacitor project's android/app/src/main/res folder>
import os, sys
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
LOGO = os.path.join(HERE, '..', '..', '..', '..', 'aluma', 'img', 'aluma-logo.webp')
NAVY = (11, 22, 54)          # the app's dark blue (the same as apple-touch-icon's corner)
res = sys.argv[1] if len(sys.argv) > 1 else sys.exit('usage: make-icons.py <res folder>')

logo = Image.open(LOGO).convert('RGBA')
w = logo.width
square = logo.crop((int(w * .07),) * 2 + (int(w * .93),) * 2)          # the logo without its rounded corners: full-bleed

DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

def adaptive_bg(px):
    # 108dp canvas: the launcher shows only the middle 72dp (circle, squircle…). The logo sits in that middle, and its
    # own edge colours are carried out to the canvas edges (each border pixel repeated), so no shape shows a seam.
    inner = int(px * 66 / 108)
    pic = square.resize((inner, inner), Image.LANCZOS).convert('RGB')
    a = (px - inner) // 2
    bg = Image.new('RGB', (px, px))
    bg.paste(pic, (a, a))
    bg.paste(pic.crop((0, 0, inner, 1)).resize((inner, a)), (a, 0))                     # top
    bg.paste(pic.crop((0, inner - 1, inner, inner)).resize((inner, px - a - inner)), (a, a + inner))   # bottom
    left = bg.crop((a, 0, a + 1, px)).resize((a, px)); bg.paste(left, (0, 0))            # left (with its corners)
    right = bg.crop((a + inner - 1, 0, a + inner, px)).resize((px - a - inner, px)); bg.paste(right, (a + inner, 0))
    return bg

for d, k in DENS.items():
    folder = os.path.join(res, f'mipmap-{d}'); os.makedirs(folder, exist_ok=True)
    legacy = round(48 * k)
    logo.resize((legacy, legacy), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher.png'))
    rnd = square.resize((legacy, legacy), Image.LANCZOS)
    mask = Image.new('L', (legacy, legacy), 0); ImageDraw.Draw(mask).ellipse((0, 0, legacy - 1, legacy - 1), fill=255)
    out = Image.new('RGBA', (legacy, legacy), (0, 0, 0, 0)); out.paste(rnd, (0, 0), mask)
    out.save(os.path.join(folder, 'ic_launcher_round.png'))
    big = round(108 * k)
    adaptive_bg(big).save(os.path.join(folder, 'ic_launcher_background.png'))
    Image.new('RGBA', (big, big), (0, 0, 0, 0)).save(os.path.join(folder, 'ic_launcher_foreground.png'))   # all in the background layer

# adaptive icon: background = the logo picture (not Capacitor's colour), foreground = empty
xml = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
'''
any_dpi = os.path.join(res, 'mipmap-anydpi-v26'); os.makedirs(any_dpi, exist_ok=True)
for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
    with open(os.path.join(any_dpi, name), 'w') as f: f.write(xml)

# splash: the logo in the middle of the app's dark blue (every splash.png Capacitor made)
for root, _, files in os.walk(res):
    if 'splash.png' in files:
        p = os.path.join(root, 'splash.png'); W, H = Image.open(p).size
        s = Image.new('RGB', (W, H), NAVY); side = int(min(W, H) * .32)
        s.paste(logo.resize((side, side), Image.LANCZOS), ((W - side) // 2, (H - side) // 2), logo.resize((side, side), Image.LANCZOS))
        s.save(p)
print('icons ok')
