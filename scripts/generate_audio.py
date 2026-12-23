"""
High-quality multi-layered procedural audio generator for "Durak 2: Dirty Tricks".
Generates rich, warm, non-beepy WAV SFX (with ADSR envelopes, filtered noise,
pitch sweeps, harmonics, and reverb/delay tails) plus a smooth seamless lounge BGM loop.
"""
import os
import wave
import math
import numpy as np

SR = 44100
OUT_DIR = os.path.join("public", "assets", "audio")
os.makedirs(OUT_DIR, exist_ok=True)


def save_wav(filename: str, samples: np.ndarray):
    samples = np.clip(samples, -1.0, 1.0)
    pcm = (samples * 32767).astype(np.int16)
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


def adsr(n: int, a: float, d: float, s_level: float, r: float) -> np.ndarray:
    na = max(1, int(a * SR))
    nd = max(1, int(d * SR))
    nr = max(1, int(r * SR))
    ns = max(0, n - na - nd - nr)
    env = np.concatenate([
        np.linspace(0.0, 1.0, na, endpoint=False),
        np.linspace(1.0, s_level, nd, endpoint=False),
        np.full(ns, s_level),
        np.linspace(s_level, 0.0, nr),
    ])
    return env[:n] if len(env) >= n else np.pad(env, (0, n - len(env)))


def add_reverb(x: np.ndarray, delays_ms=(23, 37, 53), decay=0.22) -> np.ndarray:
    out = x.copy()
    for d_ms in delays_ms:
        d = int(SR * d_ms / 1000.0)
        if d < len(out):
            out[d:] += x[:-d] * decay
            decay *= 0.65
    return out


def gen_card_deal():
    # Crisp paper whoosh + soft flick
    rng = np.random.default_rng(101)
    dur = 0.14
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    noise = rng.standard_normal(n)
    whoosh = bandpass(noise, 1200, 4800) * adsr(n, 0.015, 0.04, 0.35, 0.07)
    flick = np.sin(2 * math.pi * (420 + 260 * np.exp(-t * 35)) * t) * np.exp(-t * 40) * 0.25
    sig = (whoosh * 1.4 + flick) * 0.75
    save_wav("card_deal.wav", sig)


def gen_card_play():
    # Tactile card snap onto felt table (wood thump + crisp paper slap)
    rng = np.random.default_rng(202)
    dur = 0.16
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    thump = np.sin(2 * math.pi * (140 * np.exp(-t * 24) + 55) * t) * np.exp(-t * 28) * 0.55
    snap = bandpass(rng.standard_normal(n), 900, 4200) * np.exp(-t * 42) * 0.8
    sig = add_reverb(thump + snap, (14, 29), 0.15) * 0.85
    save_wav("card_play.wav", sig)


def gen_card_beat():
    # Punchier double-layered card beat slam
    rng = np.random.default_rng(303)
    dur = 0.20
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    body = np.sin(2 * math.pi * (185 * np.exp(-t * 20) + 68) * t) * np.exp(-t * 22) * 0.65
    crisp = bandpass(rng.standard_normal(n), 1400, 5500) * np.exp(-t * 38) * 0.9
    click = np.sin(2 * math.pi * 620 * t) * np.exp(-t * 65) * 0.25
    sig = add_reverb(body + crisp + click, (18, 34), 0.18) * 0.85
    save_wav("card_beat.wav", sig)


def gen_card_take():
    # 3 rapid soft rustling swipes (gathering cards into hand)
    rng = np.random.default_rng(404)
    dur = 0.34
    n = int(SR * dur)
    sig = np.zeros(n)
    for idx, start in enumerate([0.0, 0.08, 0.16]):
        s_idx = int(start * SR)
        m = int(0.14 * SR)
        t = np.linspace(0, 0.14, m, endpoint=False)
        rustle = bandpass(rng.standard_normal(m), 900 + idx * 200, 3400 + idx * 300)
        env = adsr(m, 0.015, 0.03, 0.3, 0.08)
        sig[s_idx:s_idx + m] += rustle * env * (0.9 - idx * 0.12)
    save_wav("card_take.wav", sig * 0.8)


def gen_trick_slap():
    # Juicy comic "CHAPALAH!" slap across the table: sharp crack + resonant sting + low punch
    rng = np.random.default_rng(505)
    dur = 0.38
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    crack = bandpass(rng.standard_normal(n), 1100, 6800) * np.exp(-t * 24) * 1.4
    punch = np.sin(2 * math.pi * (240 * np.exp(-t * 26) + 52) * t) * np.exp(-t * 18) * 0.8
    sting = np.sin(2 * math.pi * (920 * np.exp(-t * 14) + 320) * t) * np.exp(-t * 22) * 0.28
    sig = add_reverb(crack + punch + sting, (21, 41, 67), 0.28)
    sig = np.tanh(sig * 1.15) * 0.9
    save_wav("trick_slap.wav", sig)


def gen_trick_magic():
    # Shimmering roguelike trick chord (C5 -> E5 -> G5 -> B5 -> D6 warm bell arpeggio)
    dur = 0.58
    n = int(SR * dur)
    sig = np.zeros(n)
    notes = [523.25, 659.25, 783.99, 987.77, 1174.66]
    for i, f in enumerate(notes):
        start = int(i * 0.055 * SR)
        m = n - start
        t = np.linspace(0, m / SR, m, endpoint=False)
        tone = (
            np.sin(2 * math.pi * f * t) * 0.55
            + np.sin(2 * math.pi * f * 2.0 * t) * 0.22 * np.exp(-t * 8)
            + np.sin(2 * math.pi * f * 3.0 * t) * 0.08 * np.exp(-t * 14)
        )
        env = adsr(m, 0.008, 0.08, 0.25, 0.22)
        sig[start:] += tone * env * 0.35
    sig = add_reverb(sig, (29, 53, 83), 0.26)
    save_wav("trick_magic.wav", sig * 0.85)


def gen_coin_gain():
    # Crisp casino chip / golden coin double clink
    dur = 0.34
    n = int(SR * dur)
    sig = np.zeros(n)
    for offset, base_f in [(0.0, 1567.98), (0.075, 2093.0)]:
        start = int(offset * SR)
        m = n - start
        t = np.linspace(0, m / SR, m, endpoint=False)
        clink = (
            np.sin(2 * math.pi * base_f * t) * 0.5
            + np.sin(2 * math.pi * base_f * 1.503 * t) * 0.28 * np.exp(-t * 18)
            + np.sin(2 * math.pi * base_f * 2.71 * t) * 0.14 * np.exp(-t * 28)
        )
        env = np.exp(-t * 12) * adsr(m, 0.003, 0.04, 0.4, 0.12)
        sig[start:] += clink * env * 0.55
    sig = add_reverb(sig, (19, 37), 0.18)
    save_wav("coin_gain.wav", sig * 0.85)


def gen_ui_click():
    # Soft tactile wooden/glass UI pop
    dur = 0.07
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    pop = np.sin(2 * math.pi * (680 * np.exp(-t * 45) + 280) * t) * np.exp(-t * 55) * 0.55
    sig = pop * adsr(n, 0.002, 0.015, 0.2, 0.04)
    save_wav("ui_click.wav", sig)


def gen_win_fanfare():
    # Warm upbeat jazz-brass victory fanfare (C5 - E5 - G5 - C6)
    dur = 1.05
    n = int(SR * dur)
    sig = np.zeros(n)
    melody = [
        (0.00, 0.16, 523.25),
        (0.14, 0.16, 659.25),
        (0.28, 0.16, 783.99),
        (0.42, 0.58, 1046.50),
    ]
    # Soft backing chord on final note
    for start_s, length_s, f in melody:
        s_i = int(start_s * SR)
        m = min(n - s_i, int(length_s * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        tone = (
            np.sin(2 * math.pi * f * t) * 0.5
            + np.sin(2 * math.pi * f * 2 * t) * 0.22
            + np.sin(2 * math.pi * f * 3 * t) * 0.08
        )
        env = adsr(m, 0.012, 0.05, 0.65, 0.18)
        sig[s_i:s_i + m] += tone * env * 0.42
    # Harmony on last beat
    for f in [523.25, 659.25, 783.99]:
        s_i = int(0.42 * SR)
        m = n - s_i
        t = np.linspace(0, m / SR, m, endpoint=False)
        sig[s_i:] += np.sin(2 * math.pi * f * t) * adsr(m, 0.02, 0.1, 0.4, 0.25) * 0.16
    sig = add_reverb(sig, (31, 61, 97), 0.28)
    save_wav("win_fanfare.wav", np.tanh(sig) * 0.85)


def gen_lose_wah():
    # Playful descending trombone "wah-wah-waaaah"
    dur = 0.95
    n = int(SR * dur)
    sig = np.zeros(n)
    notes = [
        (0.00, 0.22, 349.23, 338.0),
        (0.24, 0.22, 329.63, 318.0),
        (0.48, 0.45, 311.13, 277.18),
    ]
    for start_s, length_s, f0, f1 in notes:
        s_i = int(start_s * SR)
        m = min(n - s_i, int(length_s * SR))
        t = np.linspace(0, m / SR, m, endpoint=False)
        freq = np.linspace(f0, f1, m)
        phase = np.cumsum(2 * math.pi * freq / SR)
        tone = (
            np.sin(phase) * 0.55
            + np.sin(2 * phase) * 0.25
            + np.sin(3 * phase) * 0.12
        )
        tone = lowpass(tone, 1100)
        env = adsr(m, 0.02, 0.06, 0.6, 0.14)
        sig[s_i:s_i + m] += tone * env * 0.5
    sig = add_reverb(sig, (27, 57), 0.22)
    save_wav("lose_wah.wav", sig * 0.85)


def gen_reward_chime():
    # Sparkling golden reward jingle (G5 -> B5 -> D6 -> G6)
    dur = 0.72
    n = int(SR * dur)
    sig = np.zeros(n)
    notes = [783.99, 987.77, 1174.66, 1567.98]
    for i, f in enumerate(notes):
        s_i = int(i * 0.075 * SR)
        m = n - s_i
        t = np.linspace(0, m / SR, m, endpoint=False)
        tone = (
            np.sin(2 * math.pi * f * t) * 0.5
            + np.sin(2 * math.pi * f * 2 * t) * 0.2 * np.exp(-t * 10)
        )
        env = adsr(m, 0.005, 0.06, 0.3, 0.28)
        sig[s_i:] += tone * env * 0.38
    sig = add_reverb(sig, (25, 49, 79), 0.25)
    save_wav("reward_chime.wav", sig * 0.85)


def gen_bgm_lounge():
    # Seamless 8-second cozy card-lounge Rhodes & upright bass loop (120 BPM, 4 bars)
    bpm = 120.0
    beat = 60.0 / bpm  # 0.5s
    total_beats = 16
    dur = beat * total_beats  # 8.0s exact seamless loop
    n = int(SR * dur)
    sig = np.zeros(n)

    # Cozy jazzy progression: Cmaj7 - Am7 - Dm7 - G7
    chords = [
        (0, [261.63, 329.63, 392.00, 493.88], 130.81),
        (4, [220.00, 261.63, 329.63, 392.00], 110.00),
        (8, [293.66, 349.23, 440.00, 523.25], 146.83),
        (12, [246.94, 293.66, 349.23, 392.00], 98.00),
    ]

    for start_beat, freqs, bass_f in chords:
        # Warm electric piano pad hits on beats 0 and 2.5 of each bar
        for rel_b, vel in [(0.0, 0.14), (2.5, 0.09)]:
            s_i = int((start_beat + rel_b) * beat * SR)
            m = min(n - s_i, int(1.8 * beat * SR))
            t = np.linspace(0, m / SR, m, endpoint=False)
            env = adsr(m, 0.025, 0.25, 0.35, 0.35)
            chord_wave = np.zeros(m)
            for f in freqs:
                chord_wave += np.sin(2 * math.pi * f * t) + 0.15 * np.sin(2 * math.pi * f * 2 * t) * np.exp(-t * 6)
            sig[s_i:s_i + m] += (chord_wave / len(freqs)) * env * vel

        # Soft walking upright bass on beats 0, 1, 2, 3
        walk = [1.0, 1.25, 1.5, 1.125]
        for b_off, mult in enumerate(walk):
            s_i = int((start_beat + b_off) * beat * SR)
            m = min(n - s_i, int(0.85 * beat * SR))
            t = np.linspace(0, m / SR, m, endpoint=False)
            f = bass_f * mult
            bass = (np.sin(2 * math.pi * f * t) * 0.7 + np.sin(2 * math.pi * f * 2 * t) * 0.2 * np.exp(-t * 10))
            env = adsr(m, 0.015, 0.12, 0.35, 0.15)
            sig[s_i:s_i + m] += bass * env * 0.16

    # Gentle brushed shaker on off-beats
    rng = np.random.default_rng(777)
    for b in range(total_beats * 2):
        s_i = int(b * 0.5 * beat * SR)
        m = min(n - s_i, int(0.06 * SR))
        noise = bandpass(rng.standard_normal(m), 3500, 7500)
        vel = 0.035 if b % 2 == 1 else 0.018
        sig[s_i:s_i + m] += noise * np.exp(-np.linspace(0, 1, m) * 7) * vel

    # Smooth crossfade edges for click-free looping
    fade = int(0.05 * SR)
    sig[:fade] *= np.linspace(0.0, 1.0, fade)
    sig[-fade:] *= np.linspace(1.0, 0.0, fade)
    save_wav("bgm_lounge.wav", sig * 0.75)


if __name__ == "__main__":
    gen_card_deal()
    gen_card_play()
    gen_card_beat()
    gen_card_take()
    gen_trick_slap()
    gen_trick_magic()
    gen_coin_gain()
    gen_ui_click()
    gen_win_fanfare()
    gen_lose_wah()
    gen_reward_chime()
    gen_bgm_lounge()
    print("All 12 audio files generated successfully.")
