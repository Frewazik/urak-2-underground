"""
Heavy, gritty, punchy Buckshot-Roulette / Liar's Bar sound design v2.
Replaces soft beeps with meaty slaps, wooden table slams, metallic lighter clinks,
special-card gritty snaps, and a moody dark-synth underground BGM loop.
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
    if peak > 0.96:
        samples = samples * (0.96 / peak)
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


def add_reverb(x: np.ndarray, delays_ms=(19, 37, 61, 89), decay=0.28) -> np.ndarray:
    out = x.copy()
    d_val = decay
    for d_ms in delays_ms:
        d = int(SR * d_ms / 1000.0)
        if d < len(out):
            out[d:] += x[:-d] * d_val
            d_val *= 0.68
    return out


def gen_heavy_slap():
    """MASSIVE БЭЙМ!! hand slap: air whoosh -> sharp meaty crack -> sub-bass punch -> cartoon dizzy stars."""
    rng = np.random.default_rng(901)
    dur = 0.85
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = np.zeros(n)

    # 0.00 - 0.11s: hand swinging through air (whoosh)
    w_len = int(0.12 * SR)
    wt = np.linspace(0, 0.12, w_len, endpoint=False)
    whoosh = bandpass(rng.standard_normal(w_len), 350, 2200) * np.sin(math.pi * wt / 0.12) ** 1.5
    sig[:w_len] += whoosh * 0.65

    # 0.10s: IMPACT! Sharp skin/slap crack + sub-bass boom + wood rattle
    imp = int(0.10 * SR)
    rem = n - imp
    it = np.linspace(0, rem / SR, rem, endpoint=False)
    crack = bandpass(rng.standard_normal(rem), 950, 8200) * np.exp(-it * 26) * 2.2
    mid_smack = bandpass(rng.standard_normal(rem), 220, 1200) * np.exp(-it * 18) * 1.5
    sub_boom = np.sin(2 * math.pi * (165 * np.exp(-it * 22) + 38) * it) * np.exp(-it * 11) * 1.15
    sig[imp:] += np.tanh((crack + mid_smack + sub_boom) * 1.35) * 0.95

    # 0.24 - 0.80s: Comic dizzy stars shimmer (high fluttering chime)
    st_start = int(0.24 * SR)
    st_len = n - st_start
    st = np.linspace(0, st_len / SR, st_len, endpoint=False)
    vib = 1.0 + 0.045 * np.sin(2 * math.pi * 14 * st)
    stars = (
        np.sin(2 * math.pi * 1318.5 * vib * st) * 0.22
        + np.sin(2 * math.pi * 1760.0 * vib * st) * 0.16
        + np.sin(2 * math.pi * 2349.3 * vib * st) * 0.10
    ) * np.exp(-st * 4.5) * np.minimum(1.0, st / 0.04)
    sig[st_start:] += stars

    sig = add_reverb(sig, (21, 43, 73), 0.26)
    save_wav("trick_slap.wav", sig)


def gen_caught_alarm():
    """Caught cheating! Heavy fist-on-table slam + gritty low industrial horn sting."""
    rng = np.random.default_rng(902)
    dur = 0.72
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)

    # Heavy table fist slam
    slam_noise = bandpass(rng.standard_normal(n), 90, 900) * np.exp(-t * 16) * 1.6
    slam_sub = np.sin(2 * math.pi * (120 * np.exp(-t * 18) + 42) * t) * np.exp(-t * 10) * 1.1

    # Menacing distorted low tritone brass sting (F2 + B2)
    sting_env = np.minimum(1.0, t / 0.03) * np.exp(-t * 3.8)
    saw1 = np.tanh(np.sin(2 * math.pi * 87.31 * t) * 2.8)
    saw2 = np.tanh(np.sin(2 * math.pi * 123.47 * t) * 2.8)
    sting = lowpass((saw1 + saw2) * 0.35, 720) * sting_env

    sig = add_reverb(slam_noise + slam_sub + sting, (23, 51, 87), 0.30)
    save_wav("caught_alarm.wav", np.tanh(sig * 1.1))


def gen_distract_clink():
    """Metallic lighter / coin tossed onto wooden table (3 decaying bounces)."""
    rng = np.random.default_rng(903)
    dur = 0.56
    n = int(SR * dur)
    sig = np.zeros(n)

    bounces = [(0.00, 1.0, 2650.0), (0.14, 0.65, 2710.0), (0.25, 0.38, 2790.0)]
    for start_s, gain, f0 in bounces:
        s_i = int(start_s * SR)
        m = min(n - s_i, int(0.24 * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        metal = (
            np.sin(2 * math.pi * f0 * t) * 0.45
            + np.sin(2 * math.pi * f0 * 1.48 * t) * 0.30
            + np.sin(2 * math.pi * f0 * 2.23 * t) * 0.18
        ) * np.exp(-t * 24)
        wood_tap = bandpass(rng.standard_normal(m), 400, 2400) * np.exp(-t * 55) * 0.55
        sig[s_i:s_i + m] += (metal + wood_tap) * gain

    sig = add_reverb(sig, (17, 33), 0.2)
    save_wav("distract_clink.wav", sig)


def gen_card_special():
    """Punchy gritty snap + dark synth shimmer for Special Weird Cards."""
    rng = np.random.default_rng(904)
    dur = 0.42
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    snap = bandpass(rng.standard_normal(n), 1100, 6200) * np.exp(-t * 36) * 1.1
    sub = np.sin(2 * math.pi * (210 * np.exp(-t * 18) + 75) * t) * np.exp(-t * 14) * 0.7
    shimmer = (
        np.sin(2 * math.pi * 440 * t) * 0.25
        + np.sin(2 * math.pi * 659.25 * t) * 0.22
        + np.sin(2 * math.pi * 880 * t) * 0.15
    ) * np.exp(-t * 8.5)
    sig = add_reverb(snap + sub + shimmer, (19, 41), 0.24)
    save_wav("card_special.wav", sig)


def gen_bgm_underground():
    """
    Buckshot Roulette-inspired brooding underground club-basement loop (110 BPM, 8 bars = 17.45s -> 4 bars = 8.727s).
    Deep pulsing analog sub-bass, muted industrial kick, dark minor pad, subtle vinyl dust.
    """
    bpm = 110.0
    beat = 60.0 / bpm
    total_beats = 16  # 4 bars seamless loop (~8.727s)
    dur = beat * total_beats
    n = int(SR * dur)
    t_all = np.linspace(0, dur, n, endpoint=False)
    sig = np.zeros(n)

    # Dark hypnotic bassline in D minor: D1 - D1 - F1 - E1
    bass_notes = [
        (0, 4, 36.71),
        (4, 4, 36.71),
        (8, 4, 43.65),
        (12, 2, 41.20),
        (14, 2, 32.70),
    ]
    for start_b, len_b, f in bass_notes:
        s_i = int(start_b * beat * SR)
        m = min(n - s_i, int(len_b * beat * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        # 8th-note pulsing bass
        pulse = 0.55 + 0.45 * np.maximum(0, np.sin(2 * math.pi * (2.0 / beat) * t))
        wave_b = np.tanh((np.sin(2 * math.pi * f * t) + 0.5 * np.sin(2 * math.pi * f * 2 * t)) * 1.9)
        wave_b = lowpass(wave_b, 260)
        sig[s_i:s_i + m] += wave_b * pulse * 0.32

    # Muted underground kick on beats 0, 2, 4, 6...
    for b in range(0, total_beats, 2):
        s_i = int(b * beat * SR)
        m = min(n - s_i, int(0.28 * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        kick = np.sin(2 * math.pi * (110 * np.exp(-t * 28) + 42) * t) * np.exp(-t * 14)
        sig[s_i:s_i + m] += kick * 0.34

    # Gritty muted snare/click on beats 1, 3, 5...
    rng = np.random.default_rng(905)
    for b in range(1, total_beats, 2):
        s_i = int(b * beat * SR)
        m = min(n - s_i, int(0.11 * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        snare = bandpass(rng.standard_normal(m), 900, 3600) * np.exp(-t * 32)
        sig[s_i:s_i + m] += snare * 0.14

    # Brooding dark minor drone pad (D3 + A3 + F3)
    pad = (
        np.sin(2 * math.pi * 146.83 * t_all) * 0.45
        + np.sin(2 * math.pi * 174.61 * t_all) * 0.32
        + np.sin(2 * math.pi * 220.00 * t_all) * 0.25
    ) * (0.7 + 0.3 * np.sin(2 * math.pi * 0.25 * t_all))
    sig += lowpass(pad, 520) * 0.10

    # Subtle underground vinyl/lamp hum texture
    dust = bandpass(rng.standard_normal(n), 1800, 5000) * 0.012
    sig += dust

    # Seamless crossfade
    fade = int(0.06 * SR)
    sig[:fade] *= np.linspace(0.0, 1.0, fade)
    sig[-fade:] *= np.linspace(1.0, 0.0, fade)
    save_wav("bgm_lounge.wav", sig * 0.85)


if __name__ == "__main__":
    gen_heavy_slap()
    gen_caught_alarm()
    gen_distract_clink()
    gen_card_special()
    gen_bgm_underground()
    print("All Buckshot-style v2 audio files generated!")
