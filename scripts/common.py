"""Shared helpers: config, paths, hashing, quiet subprocess calls."""
import hashlib
import json
import os
import subprocess
import sys

for _s in (sys.stdout, sys.stderr):  # Windows consoles default to cp1252; Indic titles need UTF-8
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent


def load_json(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save_json(p, data):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)


def config():
    return load_json(SKILL_DIR / "config.json")


def characters():
    return load_json(SKILL_DIR / "characters.json")


def work_dir(cfg):
    w = Path(os.path.expanduser(os.path.expandvars(cfg["work_dir"])))
    for sub in ("stories", "cast", "cache/tts", "cache/img", "cache/clip", "builds", "out"):
        (w / sub).mkdir(parents=True, exist_ok=True)
    return w


def h(*parts):
    s = json.dumps(parts, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha1(s.encode("utf-8")).hexdigest()[:16]


def file_hash(p):
    return hashlib.sha1(Path(p).read_bytes()).hexdigest()[:16]


def run(cmd, cwd=None):
    """Run a command quietly; on failure raise with only the last lines of stderr."""
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        tail = "\n".join(r.stderr.strip().splitlines()[-6:])
        raise RuntimeError(f"{Path(cmd[0]).name} failed: {tail}")
    return r


def ffprobe_duration(p):
    r = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)])
    return float(r.stdout.strip())


def log(msg):
    print(msg, flush=True)


def warn(msg):
    print(f"WARN {msg}", flush=True)


def die(msg):
    print(f"ERROR {msg}", flush=True)
    sys.exit(1)
