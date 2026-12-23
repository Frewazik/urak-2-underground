"""
Post-processes generated boss portrait JPGs into crisp 256x256 RGBA PNG circular avatars
with anti-aliased alpha transparency and a clean comic-gold rim border.
"""
import os
from PIL import Image, ImageDraw, ImageOps

BRAIN_DIR = r"C:\Users\user\.gemini\antigravity\brain\591a7491-efee-4d99-98fa-c4dbedd1baad"
OUT_DIR = os.path.join("public", "assets", "sprites")
os.makedirs(OUT_DIR, exist_ok=True)

PORTRAITS = {
    "boss_kolya.png": "kolya_semyorka_portrait_1797884055348.jpg",
    "boss_zina.png": "baba_zina_portrait_v2_1797884088683.jpg",
    "boss_zhora.png": "zhora_pikoviy_portrait_1797884053232.jpg",
    "boss_madam.png": "madam_blef_portrait_1797884055854.jpg",
    "boss_ded.png": "ded_shuler_avatar_1797884062638.jpg",
}

SIZE = 256
SUPERSAMPLE = 4  # 1024x1024 for buttery anti-aliased circular mask


def make_circular_avatar(src_path: str, dst_path: str):
    img = Image.open(src_path).convert("RGBA")
    # Center-crop to square
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    img = img.crop((left, top, left + side, top + side))

    big = SIZE * SUPERSAMPLE
    img = img.resize((big, big), Image.Resampling.LANCZOS)

    # Anti-aliased circular alpha mask (with 4px inner margin for clean gold ring)
    mask = Image.new("L", (big, big), 0)
    draw_mask = ImageDraw.Draw(mask)
    pad = 8 * SUPERSAMPLE
    draw_mask.ellipse((pad, pad, big - pad, big - pad), fill=255)

    out = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)

    # Crisp dark-gold comic double ring border
    ring = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(ring)
    d.ellipse((pad - 4 * SUPERSAMPLE, pad - 4 * SUPERSAMPLE, big - pad + 4 * SUPERSAMPLE, big - pad + 4 * SUPERSAMPLE),
              outline=(24, 24, 31, 255), width=6 * SUPERSAMPLE)
    d.ellipse((pad, pad, big - pad, big - pad),
              outline=(245, 196, 81, 255), width=5 * SUPERSAMPLE)

    out = Image.alpha_composite(out, ring)
    out = out.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    out.save(dst_path, "PNG", optimize=True)
    print(f"Saved {dst_path} ({os.path.getsize(dst_path)} bytes)")


if __name__ == "__main__":
    for out_name, src_name in PORTRAITS.items():
        src = os.path.join(BRAIN_DIR, src_name)
        dst = os.path.join(OUT_DIR, out_name)
        if not os.path.exists(src):
            raise FileNotFoundError(f"Missing portrait source: {src}")
        make_circular_avatar(src, dst)
    print("All 5 portraits processed cleanly.")
