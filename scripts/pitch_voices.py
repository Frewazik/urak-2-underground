"""
Gritty underground basement voice DSP chain for real Russian male Microsoft Pavel clips:
- Natural raspy vocal grit (subtle asymmetric tube saturation)
- Warm chest-resonance bass shelf + gentle harsh-digital sibilance tame (moving-avg lowpass blend)
- Realistic smoky basement room slapback + early reflections (no sterile robotic TTS sheen!)
"""
import os
import wave
import numpy as np

DIR = os.path.join("public", "assets", "audio", "voices")


def process_gritty_male_wav(path: str, pitch_factor: float = 0.94):
    with wave.open(path, "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())

    if sw != 2 or len(raw) == 0:
        return
    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    if nch > 1:
        arr = arr.reshape(-1, nch).mean(axis=1)

    # 1. Trim leading/trailing dead silence so voice triggers instantaneously!
    abs_arr = np.abs(arr)
    active = np.where(abs_arr > 0.012)[0]
    if len(active) > 100:
        i0 = max(0, active[0] - int(sr * 0.015))
        i1 = min(len(arr), active[-1] + int(sr * 0.06))
        arr = arr[i0:i1]

    # 2. Slight natural pitch/character shift (keeps Pavel sounding human, NOT chipmunk or slow-mo)
    new_len = max(1, int(len(arr) / pitch_factor))
    x_old = np.linspace(0, 1, len(arr))
    x_new = np.linspace(0, 1, new_len)
    sig = np.interp(x_new, x_old, arr)

    # 3. Warm vintage basement-mic tone: gentle high-end soften + warm chest presence
    smooth3 = np.convolve(sig, np.array([0.22, 0.56, 0.22], dtype=np.float32), mode="same")
    warm_low = np.convolve(sig, np.ones(11, dtype=np.float32) / 11.0, mode="same")
    sig = smooth3 * 0.78 + warm_low * 0.34

    # 4. Subtle raspy smokers' grit (soft asymmetric tanh drive)
    sig = np.tanh((sig * 1.85) + 0.04) - np.tanh(0.04)

    # 5. Realistic small-room underground acoustics (early reflections)
    out = sig.copy()
    for delay_ms, gain in [(19, 0.20), (37, 0.14), (63, 0.09)]:
        d = int(sr * delay_ms / 1000.0)
        if d < len(sig):
            out[d:] += sig[:-d] * gain

    # 6. Gentle fade out tail & normalize cleanly
    fade = min(int(sr * 0.025), len(out))
    if fade > 4:
        out[-fade:] *= np.linspace(1.0, 0.0, fade)

    peak = np.max(np.abs(out)) + 1e-9
    out = np.clip(out * (0.91 / peak), -1.0, 1.0)
    pcm = (out * 32767).astype(np.int16)

    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
