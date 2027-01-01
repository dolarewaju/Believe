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


def trim(x, sr):
    loud = np.flatnonzero(np.abs(x) > 0.012)
    return x[max(0, loud[0] - int(sr * 0.03)):loud[-1] + int(sr * 0.12)] if len(loud) else x


def save(path, x, sr):
    path.parent.mkdir(parents=True, exist_ok=True)
    x = x / max(1e-6, np.abs(x).max()) * 0.85
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr)
        w.writeframes((x * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    cmd, ep, voice = sys.argv[1:4]
    k, text = Kokoro(str(WORK / "model" / "kokoro-v1.0.int8.onnx"), str(WORK / "model" / "voices-v1.0.bin")), lines(ep)
    say = lambda t, v, s: (lambda r: (trim(r[0], r[1]), r[1]))(k.create(spoken(t), voice=v, speed=s, lang="en-gb" if v[0] == "b" else "en-us"))
    if cmd == "samples":
        print(sorted(k.get_voices()))
        for v in voice.split(","):
            a, sr = say(text[0], v, 0.9)
            b, _ = say(text[7], v, 0.88)
            save(WORK / "voice" / "samples" / f"{v}.wav", np.concatenate([a, np.zeros(int(sr * 0.5)), b]), sr)
            print(v, "ok", flush=True)
    else:
        speed, out = float(sys.argv[4]) if len(sys.argv) > 4 else 0.9, {}
        for i, t in enumerate(text):
            x, sr = say(t, voice, speed)
            save(WORK / "voice" / ep / f"{i}.wav", x, sr)
            out[i] = round(len(x) / sr, 2)
        print(json.dumps({"voice": voice, "lines": len(text), "seconds": round(sum(out.values()), 1), "each": out}))
