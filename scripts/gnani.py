"""Gnani Vachana voice engine: Indian-language narration and cloned voices.

Used when a story sets "language" (e.g. "hi-IN") or config "voice_engine" is "gnani".
Needs GNANI_API_KEY (create it at app.gnani.ai). Docs: https://docs.gnani.ai
"""
import io
import json
import os
import time
import urllib.error
import urllib.request

import numpy as np
import soundfile as sf

from common import h

API = "https://api.vachana.ai"
MODEL = "timbre-v3.0"  # every v3.0 voice speaks all 10 supported languages
LANGS = ["en-IN", "hi-IN", "hi-en", "bn-IN", "ta-IN", "te-IN", "kn-IN", "ml-IN", "mr-IN", "pa-IN", "gu-IN"]
FEMALE = ["Shivani", "Sneha", "Kalpana", "Riyaa", "Swathi", "Rekha", "Tarika", "Sohini", "Vasudha", "Neelam"]
MALE = ["Rahulmehta", "Devansh", "Arko", "Prakash", "Nitin", "Rajeev", "Shubham", "Yashraj", "Mahendra", "Vinod"]
# Kokoro voices are only for English; these map our cast onto Gnani voices with the same feel.
NARRATOR = {"am_michael": "Rajeev", "am_onyx": "Mahendra", "bm_george": "Vinod"}


def key():
    k = os.environ.get("GNANI_API_KEY")
    if not k:
        raise RuntimeError("GNANI_API_KEY is not set (create one at app.gnani.ai)")
    return k


def voice_for(cid, ch):
    """A stable, distinct Gnani voice for each character (override with "gnani_voice")."""
    if ch.get("gnani_voice"):
        return ch["gnani_voice"]
    v = ch.get("voice", "am_michael")
    if v in NARRATOR:
        return NARRATOR[v]
    pool = FEMALE if v[1] == "f" else MALE
    return pool[int(h(cid), 16) % len(pool)]


def _post(path, body=None, files=None, tries=4):
    hdr = {"X-API-Key-ID": key(), "User-Agent": "pen-and-paper/1.0 (+https://github.com/ruyamB/pen-and-paper)", "Accept": "*/*"}
    if files:
        bnd = "----pnp" + h(time.time())
        name, data = files
        payload = (f"--{bnd}\r\nContent-Disposition: form-data; name=\"audio_file\"; filename=\"{name}\"\r\n"
                   f"Content-Type: audio/wav\r\n\r\n").encode() + data + f"\r\n--{bnd}--\r\n".encode()
        hdr["Content-Type"] = f"multipart/form-data; boundary={bnd}"
    else:
        payload = json.dumps(body).encode()
        hdr["Content-Type"] = "application/json"
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(API + path, payload, hdr), timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            msg = e.read()[:300].decode("utf-8", "replace")
            if e.code == 429 and i < tries - 1:  # only one request in flight per key
                time.sleep(1.5 * (i + 1))
                continue
            raise RuntimeError(f"Gnani {e.code}: {msg}") from None
        except (TimeoutError, urllib.error.URLError) as e:  # a stalled request: retry rather than fail the build
            if i == tries - 1:
                raise RuntimeError(f"Gnani: no response after {tries} tries ({e})") from None
            time.sleep(1)
    raise RuntimeError("Gnani: too many retries")


def clone_embedding(sample, cache):
    """Voice cloning: a 5-30 s WAV/MP3 of one consenting speaker -> cached speaker embedding."""
    data = open(sample, "rb").read()
    f = cache / f"clone-{h(data)}.json"
    if f.exists():
        return json.loads(f.read_text())
    r = json.loads(_post("/api/v1/tts/voice-clone/embeddings", files=(os.path.basename(sample), data)))
    emb = r["data"]["voice_clone_embedding"]
    f.write_text(json.dumps(emb))
    return emb


def synth(text, cid, ch, language, sr, cache):
    """Returns float32 mono audio at sample rate sr."""
    audio_cfg = {"sample_rate": sr, "num_channels": 1, "container": "wav"}
    if ch.get("clone"):
        body = {"text": text, "speaker_embedding": clone_embedding(ch["clone"], cache), "audio_config": audio_cfg}
    else:
        speed = min([0.8, 1.0, 1.2], key=lambda s: abs(s - ch.get("speed", 1.0)))
        body = {"text": text, "model": MODEL, "voice": voice_for(cid, ch), "language": language,
                "speed": speed, "audio_config": audio_cfg}
    a, rate = sf.read(io.BytesIO(_post("/api/v1/tts/inference", body)), dtype="float32")
    if a.ndim > 1:
        a = a.mean(axis=1)
    if rate != sr:  # simple linear resample, only if the API ignored our rate
        a = np.interp(np.linspace(0, len(a), int(len(a) * sr / rate), endpoint=False), np.arange(len(a)), a).astype("float32")
    return a
