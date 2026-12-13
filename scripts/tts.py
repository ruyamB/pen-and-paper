"""Kokoro TTS per line -> one voice track + word timings for the whole story."""
import os
import tempfile
import warnings

import numpy as np
import soundfile as sf

from common import h, load_json, run, save_json

SR = 24000
_pipes = {}

warnings.filterwarnings("ignore")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")


def _pipe(voice):
    lang = voice[0]
    if lang not in _pipes:
        import logging
        logging.disable(logging.WARNING)
        from kokoro import KPipeline
        _pipes[lang] = KPipeline(lang_code=lang, repo_id="hexgrad/Kokoro-82M")
    return _pipes[lang]


def _is_word(t):
    return any(c.isalnum() for c in t)


def _even_words(text, dur):
    ws = text.split()
    total = sum(len(w) for w in ws) or 1
    out, t = [], 0.0
    for w in ws:
        d = dur * len(w) / total
        out.append({"w": w, "s": t, "e": t + d})
        t += d
    return out


def _pitch(audio, p):
    """Shift pitch by factor p while keeping duration (ffmpeg asetrate + atempo)."""
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, "a.wav"), os.path.join(d, "b.wav")
        sf.write(a, audio, SR)
        run(["ffmpeg", "-y", "-v", "error", "-i", a, "-af",
             f"asetrate={int(SR * p)},aresample={SR},atempo={1 / p:.5f}", b])
        out, _ = sf.read(b, dtype="float32")
    return out


def synth_line(text, ch, cache):
    voice, speed, pitch = ch["voice"], ch.get("speed", 1.0), ch.get("pitch", 1.0)
    engine = ch.get("_engine", "kokoro")
    key = h(text, voice, speed, pitch) if engine == "kokoro" else \
        h(text, engine, ch.get("_lang"), ch.get("_id"), ch.get("gnani_voice"), ch.get("clone"), speed, pitch)
    wav, meta = cache / f"{key}.wav", cache / f"{key}.json"
    if wav.exists() and meta.exists():
        a, _ = sf.read(wav, dtype="float32")
        return a, load_json(meta)

    parts, words, off = [], [], 0.0
    if engine == "gnani":  # Indian languages / cloned voices; no word timestamps, so timing is spread by length
        import gnani
        parts.append(gnani.synth(text, ch["_id"], ch, ch.get("_lang", "en-IN"), SR, cache))
    for r in (_pipe(voice)(text, voice=voice, speed=speed) if engine == "kokoro" else []):
        if r.audio is None:
            continue
        a = r.audio.cpu().numpy() if hasattr(r.audio, "cpu") else np.asarray(r.audio)
        for t in (getattr(r, "tokens", None) or []):
            s, e, txt = getattr(t, "start_ts", None), getattr(t, "end_ts", None), (t.text or "").strip()
            if not txt:
                continue
            if _is_word(txt) and s is not None and e is not None:
                words.append({"w": txt, "s": off + s, "e": off + e})
            elif not _is_word(txt) and words:
                words[-1]["w"] += txt
        parts.append(a.astype("float32"))
        off += len(a) / SR
    audio = np.concatenate(parts) if parts else np.zeros(int(SR * 0.5), "float32")

    # trim silence, keep 40 ms margins
    loud = np.where(np.abs(audio) > 0.01)[0]
    if len(loud):
        a0 = max(0, loud[0] - int(0.04 * SR))
        a1 = min(len(audio), loud[-1] + int(0.04 * SR))
        audio = audio[a0:a1]
        for w in words:
            w["s"] = max(0.0, w["s"] - a0 / SR)
            w["e"] = max(w["s"], w["e"] - a0 / SR)
    if abs(pitch - 1.0) > 0.01:
        audio = _pitch(audio, pitch)

    dur = len(audio) / SR
    if len(words) < max(1, len(text.split()) // 2):
        words = _even_words(text, dur)
    for w in words:
        w["e"] = min(w["e"], dur)
    sf.write(wav, audio, SR)
    save_json(meta, words)
    return audio, words


def build_voice(story, cast, cfg, wd, build):
    """Returns timeline: list of {start, dur, words} per shot, writes voice.wav."""
    cache = wd / "cache" / "tts"
    gap, tail = cfg["line_gap"], cfg["tail"]
    chunks, timeline, t = [], [], 0.0
    for shot in story["shots"]:
        a, words = synth_line(shot["line"], cast[shot["who"]], cache)
        d = len(a) / SR
        timeline.append({"start": t, "dur": d + gap,
                         "words": [{"w": w["w"], "s": t + w["s"], "e": t + w["e"]} for w in words]})
        chunks += [a, np.zeros(int(gap * SR), "float32")]
        t += d + gap
    chunks.append(np.zeros(int(tail * SR), "float32"))
    timeline[-1]["dur"] += tail
    sf.write(build / "voice.wav", np.concatenate(chunks), SR)
    return timeline
