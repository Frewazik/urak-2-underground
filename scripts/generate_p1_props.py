"""
Creates Phase 1 sprites with clean alpha transparency:
1. fp_glove_slap.png: Converts our generated vfx_slap_hand.png into a gritty worn
   black leather glove with warm overhead amber highlights!
2. prop_glass.png: Gritty faceted Russian glass tumbler (гранёный стакан) with amber drink.
3. prop_ashtray.png: Battered metal ashtray with smoldering cigarette & glowing ember.
4. prop_chips_stack.png: Messy underground stack of chips & brass coins.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

OUT_DIR = os.path.join("public", "assets", "sprites")
os.makedirs(OUT_DIR, exist_ok=True)


def make_black_glove_slap():
    src = os.path.join(OUT_DIR, "vfx_slap_hand.png")
    img = Image.open(src).convert("RGBA")
    arr = np.array(img, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    # Luminance of original hand -> map to worn dark charcoal/black leather with subtle warm amber sheen
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    norm = np.clip(lum / 255.0, 0.0, 1.0)
    # Leather curve: dark shadows, crisp warm-gray highlights on ridges
    leather = (norm ** 1.65) * 115.0 + 16.0
    out = np.zeros_like(arr)
    out[:, :, 0] = np.clip(leather * 1.06, 0, 255)
    out[:, :, 1] = np.clip(leather * 1.00, 0, 255)
    out[:, :, 2] = np.clip(leather * 0.96, 0, 255)
    out[:, :, 3] = a
    dst = os.path.join(OUT_DIR, "fp_glove_slap.png")
    Image.fromarray(out.astype(np.uint8)).save(dst, "PNG", optimize=True)
    print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


def make_faceted_glass():
    S = 4
    w, h = 160 * S, 190 * S
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Outer tumbler silhouette (trapezoid)
    top_l, top_r, top_y = 32 * S, 128 * S, 24 * S
    bot_l, bot_r, bot_y = 44 * S, 116 * S, 168 * S

    # Glass base shadow
    d.ellipse((38 * S, 158 * S, 122 * S, 178 * S), fill=(10, 12, 14, 150))

    # Glass body translucent fill
    d.polygon([(top_l, top_y), (top_r, top_y), (bot_r, bot_y), (bot_l, bot_y)],
              fill=(185, 205, 210, 82), outline=(220, 235, 240, 195), width=3 * S)

    # Amber drink inside (lower 58%)
    liq_y = 84 * S
    liq_l = int(top_l + (bot_l - top_l) * ((liq_y - top_y) / (bot_y - top_y))) + 4 * S
    liq_r = int(top_r + (bot_r - top_r) * ((liq_y - top_y) / (bot_y - top_y))) - 4 * S
    d.polygon([(liq_l, liq_y), (liq_r, liq_y), (bot_r - 5 * S, bot_y - 10 * S), (bot_l + 5 * S, bot_y - 10 * S)],
              fill=(182, 102, 24, 215))
    d.ellipse((liq_l, liq_y - 7 * S, liq_r, liq_y + 7 * S), fill=(224, 146, 46, 235), outline=(252, 211, 120, 190), width=2 * S)

    # Classic vertical facets (грани стакана)
    for frac in [0.22, 0.42, 0.62, 0.80]:
        x_t = int(top_l + (top_r - top_l) * frac)
        x_b = int(bot_l + (bot_r - bot_l) * frac)
        d.line([(x_t, top_y + 10 * S), (x_b, bot_y - 12 * S)], fill=(255, 255, 255, 95), width=2 * S)

    # Thick glass bottom rim
    d.polygon([(bot_l, bot_y - 14 * S), (bot_r, bot_y - 14 * S), (bot_r, bot_y), (bot_l, bot_y)],
              fill=(210, 225, 230, 140))

    # Top glass ellipse rim + warm highlight
    d.ellipse((top_l, top_y - 8 * S, top_r, top_y + 8 * S), fill=(215, 230, 235, 70), outline=(245, 248, 250, 220), width=3 * S)
    # Specular reflection streak on left
    d.polygon([(40 * S, 36 * S), (49 * S, 36 * S), (56 * S, 152 * S), (49 * S, 152 * S)], fill=(255, 252, 235, 110))

    out = img.resize((160, 190), Image.Resampling.LANCZOS)
    dst = os.path.join(OUT_DIR, "prop_glass.png")
    out.save(dst, "PNG", optimize=True)
    print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


def make_ashtray():
    S = 4
    w, h = 190 * S, 130 * S
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Shadow
    d.ellipse((24 * S, 62 * S, 166 * S, 114 * S), fill=(8, 10, 12, 165))
    # Outer metallic rim
    d.ellipse((22 * S, 42 * S, 168 * S, 106 * S), fill=(72, 76, 84, 255), outline=(28, 30, 34, 255), width=3 * S)
    # Top rim bevel
    d.ellipse((26 * S, 36 * S, 164 * S, 92 * S), fill=(116, 122, 132, 255), outline=(175, 180, 190, 200), width=2 * S)
    # Inner dark bowl + ash pile
    d.ellipse((42 * S, 46 * S, 148 * S, 84 * S), fill=(36, 38, 44, 255))
    d.ellipse((62 * S, 58 * S, 126 * S, 80 * S), fill=(95, 96, 102, 220))

    # Lit cigarette resting across the right notch
    # Paper body
    d.polygon([(92 * S, 64 * S), (164 * S, 34 * S), (168 * S, 43 * S), (96 * S, 73 * S)],
              fill=(242, 236, 220, 255), outline=(40, 38, 35, 255), width=2 * S)
    # Orange filter tip
    d.polygon([(144 * S, 42 * S), (164 * S, 34 * S), (168 * S, 43 * S), (148 * S, 51 * S)],
              fill=(218, 132, 52, 255))
    # Glowing red-orange ember at left tip!
    d.ellipse((86 * S, 62 * S, 100 * S, 76 * S), fill=(255, 86, 24, 255))
    d.ellipse((89 * S, 65 * S, 97 * S, 73 * S), fill=(255, 210, 90, 255))

    out = img.resize((190, 130), Image.Resampling.LANCZOS)
    dst = os.path.join(OUT_DIR, "prop_ashtray.png")
    out.save(dst, "PNG", optimize=True)
    print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


def make_chips_stack():
    S = 4
    w, h = 160 * S, 140 * S
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Shadow
    d.ellipse((24 * S, 86 * S, 138 * S, 124 * S), fill=(8, 10, 12, 160))

    # Stack 1 (left, taller gold/red chips)
    colors1 = [(185, 42, 42), (218, 165, 48), (185, 42, 42), (218, 165, 48), (185, 42, 42)]
    for i, col in enumerate(colors1):
        y = (94 - i * 11) * S
        d.ellipse((26 * S, y, 88 * S, y + 26 * S), fill=(col[0] - 40, col[1] - 25, col[2] - 15, 255), outline=(22, 20, 18, 255), width=2 * S)
        d.ellipse((26 * S, y - 5 * S, 88 * S, y + 21 * S), fill=(col[0], col[1], col[2], 255), outline=(250, 232, 180, 220), width=2 * S)

    # Stack 2 (right, brass coins)
    for i in range(3):
        y = (100 - i * 10) * S
        d.ellipse((78 * S, y, 134 * S, y + 22 * S), fill=(176, 124, 24, 255), outline=(26, 20, 12, 255), width=2 * S)
        d.ellipse((78 * S, y - 4 * S, 134 * S, y + 18 * S), fill=(245, 196, 81, 255), outline=(255, 244, 200, 220), width=2 * S)

    out = img.resize((160, 140), Image.Resampling.LANCZOS)
    dst = os.path.join(OUT_DIR, "prop_chips_stack.png")
    out.save(dst, "PNG", optimize=True)
    print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


if __name__ == "__main__":
    make_black_glove_slap()
    make_faceted_glass()
    make_ashtray()
    make_chips_stack()
    print("All Phase 1 black-glove & table prop sprites generated!")
