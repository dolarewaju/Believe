"""Free narrator for the TikTok studio (Kokoro, runs on this laptop, no account).

  python studio/voice.py samples EPISODE bm_george,bm_lewis,...   # short audition of each voice
  python studio/voice.py narrate EPISODE VOICE [SPEED]            # one wav per line, picked up by ?ep=EPISODE&voice
"""
import json
import re
import sys
import wave
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

WORK = Path(__file__).resolve().parent.parent / "private" / "tiktok"


def lines(ep):
    """The narration text of an episode, in order."""
    src = (WORK / "episodes" / f"{ep}.js").read_text(encoding="utf-8")
    block = src[src.index("const lines = ["):src.index("\n];")]
    return [a or b.replace("\\'", "'") for a, b in re.findall(r"text: (?:\"([^\"]*)\"|'((?:[^'\\]|\\.)*)')", block)]


def spoken(text):  # say times and codes the way a person would
    return re.sub(r"\b(\d{1,2}):(\d{2})\b", lambda m: f"{'zero one two three four five six seven eight nine ten eleven twelve'.split()[int(m[1])]} {({'00': 'o clock', '15': 'fifteen', '30': 'thirty', '40': 'forty', '45': 'forty five'}).get(m[2], m[2])}", text)


def sounds(k, text, lang):
    """Phonemes for a line. A choice letter ("Comment A or B") is said as the letter: alone, "A" is read as the word "a"."""
    bits = re.split(r"\b(A)(?= or B\b)", spoken(text))
    return " ".join("ˈeɪ" if b == "A" else k.tokenizer.phonemize(b.strip(), lang) for b in bits if b.strip())


def trim(x, sr):
    loud = np.flatnonzero(np.abs(x) > 0.012)
    return x[max(0, loud[0] - int(sr * 0.03)):loud[-1] + int(sr * 0.12)] if len(loud) else x


def master(x, sr, pitch=1.0, room=0.10):
    """Make a dry computer voice sit like a recorded one: optional deeper pitch, warmth, gentle compression, a small room."""
    if pitch != 1.0:  # played slower = deeper; the speech itself is generated faster to compensate
        x = np.interp(np.arange(0, len(x) - 1, pitch), np.arange(len(x)), x)
    f, X = np.fft.rfftfreq(len(x), 1 / sr), np.fft.rfft(x)
    db = -30 * (f < 70) + 3.5 * np.exp(-((f - 170) / 110) ** 2) - 3 * np.exp(-((f - 420) / 200) ** 2) + 2 * np.exp(-((f - 3200) / 1300) ** 2) - 5 * np.exp(-((f - 7200) / 1500) ** 2) - 8 * (f > 10500)
    x = np.fft.irfft(X * 10 ** (db / 20), len(x))
    n = int(sr * 0.02)
    env = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, "same")) + 1e-4
    x = x * np.clip((0.12 / np.maximum(env, 0.02)) ** 0.45, 0.5, 2.2)
    t = np.arange(int(sr * 0.5)) / sr
    ir = np.random.default_rng(1).standard_normal(len(t)) * np.exp(-t * 11) * (t > 0.012)
    L = len(x) + len(ir)
    wet = np.fft.irfft(np.fft.rfft(x, L) * np.fft.rfft(ir / np.sqrt((ir ** 2).sum()), L), L)
    return np.tanh((np.pad(x, (0, len(ir))) + room * wet) * 1.6) / 1.6


def bed(n, sr):
    """Rain and a low hum, as in the video."""
    w = np.random.default_rng(2).standard_normal(n)
    f = np.fft.rfftfreq(n, 1 / sr)
    r = np.fft.irfft(np.fft.rfft(w) * (np.exp(-((f - 2400) / 1900) ** 2) + 1.3 * np.exp(-((f - 250) / 220) ** 2)), n)
    t = np.arange(n) / sr
    return r / np.abs(r).max() * 0.10 + 0.035 * np.sin(2 * np.pi * 55 * t) + 0.02 * np.sin(2 * np.pi * 82.6 * t)


# the narrators on offer: (voices to blend, pitch, speed)
CAST = {
    "Nicole-whisper-woman": ({"af_nicole": 1}, 1.0, 1.0),
    "Heart-American-woman": ({"af_heart": 1}, 1.0, 0.97),
    "Bella-American-woman": ({"af_bella": 1}, 1.0, 1.0),
    "Lily-British-woman": ({"bf_lily": 1}, 1.0, 1.0),
    "Fenrir-deep-American-man": ({"am_fenrir": 1}, 0.93, 1.05),
    "Puck-American-man": ({"am_puck": 1}, 1.0, 1.0),
    "Fable-British-man": ({"bm_fable": 1}, 1.0, 1.0),
    "Blend-deep-British-man": ({"bm_george": 0.5, "bm_fable": 0.3, "am_fenrir": 0.2}, 0.93, 1.06),
}


def save(path, x, sr):
    path.parent.mkdir(parents=True, exist_ok=True)
    x = x / max(1e-6, np.abs(x).max()) * 0.85
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr)
        w.writeframes((x * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    cmd, ep, voice = sys.argv[1:4]
    k, text = Kokoro(str(WORK / "model" / "kokoro-v1.0.int8.onnx"), str(WORK / "model" / "voices-v1.0.bin")), lines(ep)
    say = lambda t, v, s: (lambda r: (trim(r[0], r[1]), r[1]))(k.create(sounds(k, t, "en-gb" if v[0] == "b" else "en-us"), voice=v, speed=s, lang="en-gb" if v[0] == "b" else "en-us", is_phonemes=True))
    def perform(t, name):
        mixin, pitch, speed = CAST[name]
        style = sum(k.get_voice_style(v) * w for v, w in mixin.items())
        lang = "en-gb" if next(iter(mixin))[0] == "b" else "en-us"
        x, sr = k.create(sounds(k, t, lang), voice=style.astype(np.float32), speed=speed, lang=lang, is_phonemes=True)
        return master(trim(x, sr), sr, pitch), sr

    if cmd == "cast":  # audition over the episode's own atmosphere
        t = "Then the bell rang. Someone wanted to get off. But there was nobody else on the bus. I asked the driver who she was. He said, she used to sit where you sit."
        for n, name in enumerate(CAST if voice == "all" else voice.split(","), 1):
            x, sr = perform(t, name)
            x = np.pad(x / np.abs(x).max() * 0.8, (int(sr * 0.4), int(sr * 0.5)))
            save(WORK / "voice" / "samples2" / f"{n}-{name}.wav", x + bed(len(x), sr), sr)
            print(name, f"{len(x) / sr:.1f}s", flush=True)
    elif cmd == "samples":
        print(sorted(k.get_voices()))
        for v in voice.split(","):
            a, sr = say(text[0], v, 0.9)
            b, _ = say(text[7], v, 0.88)
            save(WORK / "voice" / "samples" / f"{v}.wav", np.concatenate([a, np.zeros(int(sr * 0.5)), b]), sr)
            print(v, "ok", flush=True)
    else:
        speed, out = float(sys.argv[4]) if len(sys.argv) > 4 else 0.9, {}
        only = {int(n) for n in sys.argv[5].split(",")} if len(sys.argv) > 5 else set(range(len(text)))  # re-record just some lines
        for i, t in enumerate(text):
            if i not in only:
                continue
            x, sr = perform(t, voice) if voice in CAST else say(t, voice, speed)
            x = trim(x, sr) if voice in CAST else x
            save(WORK / "voice" / ep / f"{i}.wav", x, sr)
            out[i] = round(len(x) / sr, 2)
        print(json.dumps({"voice": voice, "lines": len(text), "seconds": round(sum(out.values()), 1), "each": out}))
