"""
Phase 1 grounded everyday-life SFX generator (Buckshot / underground table vibe):
- phone_ring.wav: classic gritty old Nokia/mobile buzz-ring on a wooden table
- clock_slowmo.wav: deep echoing slow-motion clock tick-tock ("Зоркий глаз")
- glass_rattle.wav: faceted glass & ashtray rattling/clinking on table after a heavy slap!
"""
import os
import wave
import math
import numpy as np

SR = 44100
OUT_DIR = os.path.join("public", "assets", "audio")
os.makedirs(OUT_DIR, exist_ok=True)


def save_wav(filename: str, samples: np.ndarray):
    peak = np.max(np.abs(samples)) + 1e-9
    if peak > 0.95:
        samples = samples * (0.95 / peak)
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype(np.int16)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"Generated {path} ({len(pcm) * 2} bytes)")


def lowpass(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / SR
    alpha = dt / (rc + dt)
    y = np.zeros_like(x)
    prev = 0.0
    for i in range(len(x)):
        prev = prev + alpha * (x[i] - prev)
        y[i] = prev
    return y


def bandpass(x: np.ndarray, low_hz: float, high_hz: float) -> np.ndarray:
    return lowpass(x, high_hz) - lowpass(x, low_hz)


def add_reverb(x: np.ndarray, delays_ms=(23, 47, 79), decay=0.25) -> np.ndarray:
    out = x.copy()
    d_val = decay
    for d_ms in delays_ms:
        d = int(SR * d_ms / 1000.0)
        if d < len(out):
            out[d:] += x[:-d] * d_val
            d_val *= 0.65
    return out


def gen_phone_ring():
    """Old-school mobile ring + table vibration buzz (two classic bursts)."""
    dur = 1.15
    n = int(SR * dur)
    sig = np.zeros(n)

    for start_s in [0.0, 0.56]:
        s_i = int(start_s * SR)
        m = min(n - s_i, int(0.42 * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        # Dual-tone retro mobile trill + low table buzz (135 Hz)
        trill = np.where((np.floor(t * 16) % 2) == 0, 1318.5, 1568.0)
        phase = np.cumsum(2 * math.pi * trill / SR)
        ring = np.sin(phase) * 0.35 + np.sin(2 * phase) * 0.12
        buzz = np.tanh(np.sin(2 * math.pi * 135 * t) * 2.5) * 0.30
        env = np.minimum(1.0, t / 0.015) * np.minimum(1.0, (0.42 - t) / 0.025)
        sig[s_i:s_i + m] += (ring + buzz) * env

    save_wav("phone_ring.wav", add_reverb(sig, (17, 37), 0.18))


def gen_clock_slowmo():
    """Deep cinematic slow-motion clock tick-tock with eerie sub-bass drop."""
    rng = np.random.default_rng(707)
    dur = 1.60
    n = int(SR * dur)
    t_all = np.linspace(0, dur, n, endpoint=False)
    sig = np.zeros(n)

    # Cinematic bass whoosh slowing down
    sub = np.sin(2 * math.pi * (95 * np.exp(-t_all * 2.4) + 34) * t_all) * np.exp(-t_all * 2.2) * 0.45
    sig += sub

    # Two heavy echoing clock ticks (0.15s tick, 0.90s tock)
    for start_s, f0 in [(0.15, 1150.0), (0.90, 880.0)]:
        s_i = int(start_s * SR)
        m = min(n - s_i, int(0.22 * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        click = bandpass(rng.standard_normal(m), 900, 4200) * np.exp(-t * 65) * 0.85
        body = np.sin(2 * math.pi * f0 * t) * np.exp(-t * 42) * 0.5
        sig[s_i:s_i + m] += click + body

    save_wav("clock_slowmo.wav", add_reverb(sig, (41, 89, 149), 0.35))


def gen_glass_rattle():
    """Faceted glass & metal ashtray rattling on wooden table after slap."""
    rng = np.random.default_rng(708)
    dur = 0.55
    n = int(SR * dur)
    sig = np.zeros(n)

    hits = [(0.0, 1.0, 2180.0), (0.11, 0.65, 2240.0), (0.21, 0.35, 2195.0)]
    for start_s, gain, f0 in hits:
        s_i = int(start_s * SR)
        m = min(n - s_i, int(0.25 * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        glass = (
            np.sin(2 * math.pi * f0 * t) * 0.42
            + np.sin(2 * math.pi * f0 * 1.62 * t) * 0.25
            + np.sin(2 * math.pi * f0 * 2.41 * t) * 0.14
        ) * np.exp(-t * 19)
        clatter = bandpass(rng.standard_normal(m), 600, 3200) * np.exp(-t * 45) * 0.4
        sig[s_i:s_i + m] += (glass + clatter) * gain

    save_wav("glass_rattle.wav", add_reverb(sig, (19, 39), 0.22))


if __name__ == "__main__":
    gen_phone_ring()
    gen_clock_slowmo()
    gen_glass_rattle()
    print("Phase 1 everyday-life SFX ready!")
