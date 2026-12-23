"""
Post-processes Buckshot-style first-person room, 3 seated weird characters,
and 4 slap/dizzy VFX sprites into clean transparent RGBA PNGs.
Uses border-connected floodfill on pure black (#000000) so dark clothes/shadows
inside the characters remain 100% solid!
"""
import os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

BRAIN_DIR = r"C:\Users\user\.gemini\antigravity\brain\591a7491-efee-4d99-98fa-c4dbedd1baad"
OUT_DIR = os.path.join("public", "assets", "sprites")
os.makedirs(OUT_DIR, exist_ok=True)


def process_fp_room():
    src = os.path.join(BRAIN_DIR, "shady_card_club_bg_v2_1797918527880.jpg")
    dst = os.path.join(OUT_DIR, "fp_room_bg.jpg")
    img = Image.open(src).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
    img.save(dst, "JPEG", quality=90, optimize=True)
    print(f"Saved {dst} ({os.path.getsize(dst)} bytes)")


def floodfill_black_bg(img: Image.Image, thresh: int = 16) -> Image.Image:
    """Removes only exterior black background connected to top/left/right borders."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba)
    h, w, _ = arr.shape
    lum = arr[:, :, 0].astype(np.int16) + arr[:, :, 1].astype(np.int16) + arr[:, :, 2].astype(np.int16)
    is_black = lum <= thresh * 3

    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    # Seed from top, left, right borders (and bottom corners)
    for x in range(w):
        if is_black[0, x]:
            visited[0, x] = True
            q.append((0, x))
    for y in range(h):
        if is_black[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_black[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_black[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    # Soft 1px feather on alpha mask for crisp anti-aliased edges
    alpha_img = Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(radius=0.8))
    arr[:, :, 3] = np.array(alpha_img)
    return Image.fromarray(arr)


def process_characters():
    chars = {
        "char_kolya.png": "kolya_kepka_sprite_1797918505237.jpg",
        "char_zhora.png": "zhora_klyk_sprite_1797918551846.jpg",
        "char_lyusya.png": "tetya_lyusya_sprite_1797918507472.jpg",
    }
    for out_name, src_name in chars.items():
        src = os.path.join(BRAIN_DIR, src_name)
        img = Image.open(src).convert("RGB").resize((640, 640), Image.Resampling.LANCZOS)
        cut = floodfill_black_bg(img, thresh=14)
        # Crop horizontal empty space & top padding, keep bottom flush so torso rests on table!
        arr = np.array(cut)
        ys, xs = np.where(arr[:, :, 3] > 30)
        x0 = max(0, int(xs.min()) - 8)
        x1 = min(cut.width, int(xs.max()) + 8)
        y0 = max(0, int(ys.min()) - 8)
        cropped = cut.crop((x0, y0, x1, cut.height))
        cropped.thumbnail((512, 512), Image.Resampling.LANCZOS)
        dst = os.path.join(OUT_DIR, out_name)
        cropped.save(dst, "PNG", optimize=True)
        print(f"Saved {dst} ({cropped.size}, {os.path.getsize(dst)} bytes)")


def remove_pure_black_vfx(cell: Image.Image, mode: str = "flood") -> Image.Image:
    if mode == "flood":
        cut = floodfill_black_bg(cell, thresh=18)
    else:
        # Smooth luminance alpha for glowing stars/starburst
        arr = np.array(cell.convert("RGBA"), dtype=np.float32)
        max_c = np.max(arr[:, :, :3], axis=2)
        alpha_f = np.clip((max_c - 18.0) / (72.0 - 18.0), 0.0, 1.0)
        safe_a = np.maximum(alpha_f, 0.2)[..., None]
        arr[:, :, :3] = np.clip(arr[:, :, :3] / safe_a, 0.0, 255.0)
        arr[:, :, 3] = alpha_f * 255.0
        cut = Image.fromarray(arr.astype(np.uint8))

    arr = np.array(cut)
    ys, xs = np.where(arr[:, :, 3] > 25)
    if len(xs) > 0 and len(ys) > 0:
        pad = 6
        cut = cut.crop((
            max(0, int(xs.min()) - pad),
            max(0, int(ys.min()) - pad),
            min(cut.width, int(xs.max()) + pad),
            min(cut.height, int(ys.max()) + pad),
        ))
    cut.thumbnail((384, 384), Image.Resampling.LANCZOS)
    return cut


def process_vfx_sheet():
    src = os.path.join(BRAIN_DIR, "slap_vfx_sheet_1797918506404.jpg")
    img = Image.open(src).convert("RGB")
    w, h = img.size
    hw, hh = w // 2, h // 2
    items = [
        ("vfx_slap_hand.png", (0, 0, hw, hh), "flood"),
        ("vfx_flying_hat.png", (hw, 0, w, hh), "flood"),
        ("vfx_dizzy_stars.png", (0, hh, hw, h), "glow"),
        ("vfx_boom_burst.png", (hw, hh, w, h), "glow"),
    ]
    for name, box, mode in items:
        cell = img.crop(box)
        out = remove_pure_black_vfx(cell, mode)
        dst = os.path.join(OUT_DIR, name)
        out.save(dst, "PNG", optimize=True)
        print(f"Saved {dst} ({out.size}, {os.path.getsize(dst)} bytes)")


if __name__ == "__main__":
    process_fp_room()
    process_characters()
    process_vfx_sheet()
    print("All Buckshot-style first-person sprites processed cleanly!")
