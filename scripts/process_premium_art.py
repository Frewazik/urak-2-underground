"""
Slices and post-processes all generated Nano Banana art sheets into clean,
transparent, artifact-free production sprites in public/assets/sprites/.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

BRAIN_DIR = r"C:\Users\user\.gemini\antigravity\brain\591a7491-efee-4d99-98fa-c4dbedd1baad"
OUT_DIR = os.path.join("public", "assets", "sprites")
os.makedirs(OUT_DIR, exist_ok=True)


def process_table_bg():
    src = os.path.join(BRAIN_DIR, "card_club_table_bg_1797885110512.jpg")
    dst = os.path.join(OUT_DIR, "table_bg.jpg")
    img = Image.open(src).convert("RGB")
    img = img.resize((1600, 900), Image.Resampling.LANCZOS)
    img.save(dst, "JPEG", quality=88, optimize=True)
    print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


def make_rounded_mask(w: int, h: int, radius: int) -> Image.Image:
    scale = 4
    mask = Image.new("L", (w * scale, h * scale), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, w * scale - 1, h * scale - 1), radius=radius * scale, fill=255)
    return mask.resize((w, h), Image.Resampling.LANCZOS)


def process_card_backs():
    src = os.path.join(BRAIN_DIR, "luxury_card_backs_2x2_grid_1797885120594.jpg")
    img = Image.open(src).convert("RGB")
    w, h = img.size
    hw, hh = w // 2, h // 2

    quads = [
        ("skin_classic.png", (0, 0, hw, hh)),
        ("skin_dragon.png", (hw, 0, w, hh)),
        ("skin_frost.png", (0, hh, hw, h)),
        ("skin_neon.png", (hw, hh, w, h)),
    ]

    for name, box in quads:
        cell = img.crop(box)
        # Trim 12px border to avoid divider lines
        cw, ch = cell.size
        cell = cell.crop((14, 14, cw - 14, ch - 14))
        arr = np.array(cell, dtype=np.int16)
        # Background is dark charcoal (~26,26,26) sampled from corners
        bg = np.median(
            np.vstack([arr[:8, :8].reshape(-1, 3), arr[-8:, -8:].reshape(-1, 3)]),
            axis=0,
        )
        dist = np.sqrt(np.sum((arr - bg) ** 2, axis=2))
        mask = dist > 20
        ys, xs = np.where(mask)
        if len(xs) > 0 and len(ys) > 0:
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            # Slight 2px inset to keep crisp card edge
            card_crop = cell.crop((x0 + 2, y0 + 2, x1 - 2, y1 - 2))
        else:
            card_crop = cell

        card_rgba = card_crop.resize((200, 280), Image.Resampling.LANCZOS).convert("RGBA")
        rmask = make_rounded_mask(200, 280, 16)
        card_rgba.putalpha(rmask)
        dst = os.path.join(OUT_DIR, name)
        card_rgba.save(dst, "PNG", optimize=True)
        print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


def remove_dark_bg_smooth(cell: Image.Image) -> Image.Image:
    """Cleanly removes flat dark-navy background and un-premultiplies glow halo so zero dark fringe remains."""
    arr = np.array(cell.convert("RGBA"), dtype=np.float32)
    corners = np.vstack([
        arr[:10, :10, :3].reshape(-1, 3),
        arr[:10, -10:, :3].reshape(-1, 3),
        arr[-10:, :10, :3].reshape(-1, 3),
        arr[-10:, -10:, :3].reshape(-1, 3),
    ])
    bg = np.median(corners, axis=0)
    dist = np.sqrt(np.sum((arr[:, :, :3] - bg) ** 2, axis=2))

    # Cleaner cutoff to remove faint dark-navy haze while keeping bright icon & sparkles
    alpha_f = np.clip((dist - 28.0) / (68.0 - 28.0), 0.0, 1.0)
    # Un-premultiply color from bg so semi-transparent glow edges stay bright instead of muddy
    safe_a = np.maximum(alpha_f, 0.18)[..., None]
    rgb_clean = np.clip((arr[:, :, :3] - bg * (1.0 - alpha_f[..., None])) / safe_a, 0.0, 255.0)
    arr[:, :, :3] = np.where(alpha_f[..., None] > 0.02, rgb_clean, 0.0)
    arr[:, :, 3] = alpha_f * 255.0

    ys, xs = np.where(arr[:, :, 3] > 35)
    out = Image.fromarray(arr.astype(np.uint8))
    if len(xs) > 0 and len(ys) > 0:
        pad = 6
        x0 = max(0, int(xs.min()) - pad)
        y0 = max(0, int(ys.min()) - pad)
        x1 = min(out.width, int(xs.max()) + pad)
        y1 = min(out.height, int(ys.max()) + pad)
        cropped = out.crop((x0, y0, x1, y1))
        side = max(cropped.width, cropped.height)
        sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        sq.paste(cropped, ((side - cropped.width) // 2, (side - cropped.height) // 2))
        return sq.resize((128, 128), Image.Resampling.LANCZOS)
    return out.resize((128, 128), Image.Resampling.LANCZOS)


def process_icon_grid(filename: str, names: list):
    src = os.path.join(BRAIN_DIR, filename)
    img = Image.open(src).convert("RGB")
    w, h = img.size
    cw, ch = w // 3, h // 2
    for idx, out_name in enumerate(names):
        col = idx % 3
        row = idx // 3
        cell = img.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
        icon = remove_dark_bg_smooth(cell)
        dst = os.path.join(OUT_DIR, out_name)
        icon.save(dst, "PNG", optimize=True)
        print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


def process_court_medallions():
    src = os.path.join(BRAIN_DIR, "court_medallions_2x2_1797885116692.jpg")
    img = Image.open(src).convert("RGB")
    w, h = img.size
    hw, hh = w // 2, h // 2

    quads = [
        ("court_jack.png", (0, 0, hw, hh)),
        ("court_queen.png", (hw, 0, w, hh)),
        ("court_king.png", (0, hh, hw, h)),
        ("court_ace.png", (hw, hh, w, h)),
    ]

    for name, box in quads:
        cell = img.crop(box)
        arr = np.array(cell, dtype=np.float32)
        bg = np.median(arr[:12, :12].reshape(-1, 3), axis=0)
        dist = np.sqrt(np.sum((arr - bg) ** 2, axis=2))
        ys, xs = np.where(dist > 26)
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        # Make exact square around the circular medallion
        cx = (x0 + x1) / 2.0
        cy = (y0 + y1) / 2.0
        radius = max(x1 - x0, y1 - y0) / 2.0
        sq_box = (
            int(round(cx - radius)),
            int(round(cy - radius)),
            int(round(cx + radius)),
            int(round(cy + radius)),
        )
        med = cell.crop(sq_box).resize((192 * 4, 192 * 4), Image.Resampling.LANCZOS).convert("RGBA")
        # Clean anti-aliased circular alpha mask hugging the outer gold rim
        mask = Image.new("L", med.size, 0)
        d = ImageDraw.Draw(mask)
        inset = 4
        d.ellipse((inset, inset, med.width - inset, med.height - inset), fill=255)
        med.putalpha(mask)
        med = med.resize((192, 192), Image.Resampling.LANCZOS)
        dst = os.path.join(OUT_DIR, name)
        med.save(dst, "PNG", optimize=True)
        print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


if __name__ == "__main__":
    process_table_bg()
    process_card_backs()
    process_icon_grid(
        "trick_icons_grid_1797885125254.jpg",
        [
            "trick_peek.png",
            "trick_chapalah.png",
            "trick_marked_trump.png",
            "trick_swap.png",
            "trick_snowdrift.png",
            "trick_ballast.png",
        ],
    )
    process_icon_grid(
        "relic_icons_grid_3x2_1797885118032.jpg",
        [
            "relic_transfer_master.png",
            "relic_lucky_six.png",
            "relic_gold_ring.png",
            "relic_trump_magnet.png",
            "relic_spare_sleeve.png",
            "icon_trophy.png",
        ],
    )
    process_court_medallions()
    print("All 21 premium art sprites processed cleanly!")
