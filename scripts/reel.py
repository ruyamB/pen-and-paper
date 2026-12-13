"""pen and paper: story reel builder.

  python reel.py doctor              check dependencies, key and fonts
  python reel.py cast                list the cast (short)
  python reel.py init-sfx            create basic placeholder sound effects
  python reel.py build a.json [b.json ...] [--draft]
"""
import argparse
import os
import re
import shutil
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import SKILL_DIR, characters, config, die, load_json, log, run, save_json, warn, work_dir  # noqa: E402


def validate(story, cast, path):
    errs = []
    if not story.get("title"):
        errs.append("missing title")
    shots = story.get("shots") or []
    if not 1 <= len(shots) <= 40:
        errs.append("shots must have 1-40 items")
    mode = config().get("visuals", "3d")
    for i, s in enumerate(shots, 1):
        if s.get("who") not in cast:
            errs.append(f"shot {i}: who '{s.get('who')}' not in characters.json")
        if not str(s.get("line", "")).strip():
            errs.append(f"shot {i}: empty line")
        if mode == "ai" and not str(s.get("scene", "")).strip():
            errs.append(f"shot {i}: empty scene")
        for c in s.get("chars") or []:
            if c not in cast:
                errs.append(f"shot {i}: chars '{c}' not in characters.json")
    genres = load_json(SKILL_DIR / "genres.json")
    lang = story.get("language", "en")
    if lang != "en":
        from gnani import LANGS
        if lang not in LANGS:
            errs.append(f"language must be en or one of: {', '.join(LANGS)} (Gnani has no Odia voice yet)")
    if story.get("genre") not in genres:
        errs.append(f"genre must be one of: {', '.join(genres)}")
    if mode == "3d" and shots:
        from scene3d import validate3d
        errs += validate3d(story, cast)
    if shots and not errs:
        from storycheck import lint, structure
        errs += structure(story) + lint(story)
    if errs:
        from dataset import record_rejected
        record_rejected(story, story.get("slug") or path.stem, errs)
        die(f"{path.name}: " + "; ".join(errs[:10]))
    story.setdefault("slug", re.sub(r"[^a-z0-9-]+", "-", path.stem.lower()).strip("-"))


def build(path, draft):
    from assemble import assemble
    from qc import qc
    from tts import build_voice
    from visuals import build_visuals

    t0 = time.time()
    cfg, cast = config(), characters()
    wd = work_dir(cfg)
    story = load_json(path)
    validate(story, cast, path)
    slug = story["slug"] + ("-draft" if draft else "")
    b = wd / "builds" / slug
    b.mkdir(parents=True, exist_ok=True)
    out = wd / "out" / f"{slug}.mp4"

    genre = load_json(SKILL_DIR / "genres.json")[story["genre"]]
    cfg["caption"] = cfg["captions"][story.get("captions") or genre["captions"]]
    lang = story.get("language", "en")
    engine = "gnani" if (lang != "en" or cfg.get("voice_engine") == "gnani" or story.get("voice_engine") == "gnani") else "kokoro"
    voiced = {k: {**v, "speed": round(v.get("speed", 1.0) * genre["speed"], 3), "_id": k, "_engine": engine,
                  "_lang": "en-IN" if lang == "en" else lang} for k, v in cast.items()}
    if lang != "en":  # Latin caption fonts have no Indic glyphs
        cfg["caption"] = {**cfg["caption"], "font": cfg.get("indic_font", "Nirmala UI"), "uppercase": False}
    timeline = build_voice(story, voiced, cfg, wd, b)
    hook_s = timeline[0]["dur"] - cfg["line_gap"]
    if hook_s > 3.3:
        from dataset import record_rejected
        msg = f"shot 1 hook takes {hook_s:.1f}s to say (max 3.3s), shorten it"
        record_rejected(story, story["slug"], [msg])
        die(f"{path.name}: {msg}")
    size = None
    if cfg.get("visuals", "3d") == "3d":
        from scene3d import render3d
        render_line, size = render3d(story, cast, cfg, timeline, b, draft, genre)
        vis, rep = None, {"new_refs": [], "new_images": 0, "new_clips": 0, "errors": [], "spent": 0.0, "render": render_line}
    else:
        vis, rep = build_visuals(story, cast, cfg, wd, timeline, draft)
    res = assemble(story, timeline, vis, cfg, b, out)
    n_words = sum(len(t["words"]) for t in timeline)
    allowed = [(t["start"], t["start"] + t["dur"]) for s, t in zip(story["shots"], timeline)
               if any(str(f).startswith(("timeskip", "darken")) for f in s.get("fx", []))]  # intentional black cards
    ok, lines = qc(out, res["total"], cfg, vis, n_words, res["captions"], size, allowed)

    if ok and not draft:
        from dataset import record_passed
        record_passed(story, story["slug"], lines)
    save_json(b / "manifest.json", {"story": str(path), "timeline": timeline, "report": rep,
                                    "visuals": [{k: str(v) if v else None for k, v in x.items()} for x in vis or []]})
    log(f"== {story['title']} -> {out}")
    for l in lines:
        log(l)
    for e in rep["errors"][:5]:
        log(f"ERROR {e}")
    if rep["new_refs"]:
        log(f"new character refs: {', '.join(rep['new_refs'])} (saved in {wd / 'cast'})")
    if rep.get("render"):
        log(f"3d: {rep['render']}; cost $0.00; {story['genre']}, {len(story['shots'])} shots, {res['total']:.1f}s, "
            f"music {res['music'] or 'none'}, {time.time() - t0:.0f}s build")
    else:
        log(f"generated: {rep['new_images']} images, {rep['new_clips']} clips; est. cost ${rep['spent']:.2f}; "
            f"{len(story['shots'])} shots, {res['total']:.1f}s, music {res['music'] or 'none'}, {time.time() - t0:.0f}s build")
    return ok


def doctor():
    probs = []
    for exe in ("ffmpeg", "ffprobe"):
        if not shutil.which(exe):
            probs.append(f"{exe} not on PATH")
    if shutil.which("ffmpeg"):
        filters = run(["ffmpeg", "-hide_banner", "-filters"]).stdout
        for f in ("subtitles", "zoompan", "sidechaincompress", "loudnorm", "gradients"):
            if f" {f} " not in filters:
                probs.append(f"ffmpeg lacks filter {f} (use a full build)")
    for mod in ("kokoro", "soundfile", "numpy", "fal_client"):
        try:
            __import__(mod)
        except Exception as e:  # noqa: BLE001
            probs.append(f"python module {mod} missing ({type(e).__name__}); pip install -r {SKILL_DIR / 'scripts' / 'requirements.txt'}")
    if config().get("visuals", "3d") == "ai" and not os.environ.get("FAL_KEY"):
        probs.append("FAL_KEY not set (needed for AI images/clips; --draft works without it)")
    if not shutil.which("node"):
        probs.append("node not on PATH (needed for the 3D renderer)")
    if not (SKILL_DIR / "renderer" / "node_modules" / "three").exists():
        probs.append(f"renderer deps missing: run npm install in {SKILL_DIR / 'renderer'}")
    if not any((SKILL_DIR / "assets" / "music").glob("*.*")):
        warn("no music in assets/music (videos will have voice + sfx only)")
    if not any((SKILL_DIR / "assets" / "sfx").glob("*.*")):
        warn("no sfx in assets/sfx; run: python reel.py init-sfx")
    if not os.environ.get("GNANI_API_KEY"):
        log("INFO GNANI_API_KEY not set: English (Kokoro) only; Indian languages and cloned voices need it")
    if not os.environ.get("ADAPTION_API_KEY"):
        log("INFO ADAPTION_API_KEY not set: writer-model training (teach.py) disabled")
    if probs:
        for p in probs:
            log(f"PROBLEM {p}")
    else:
        log("OK all dependencies present")
    log(f"work dir: {work_dir(config())}")


def init_sfx():
    d = SKILL_DIR / "assets" / "sfx"
    d.mkdir(parents=True, exist_ok=True)
    recipes = {
        "whoosh": "anoisesrc=d=0.6:c=pink:a=0.6,highpass=f=400,lowpass=f=3000,afade=t=in:d=0.25,afade=t=out:st=0.3:d=0.3",
        "boom": "sine=f=55:d=1.2,volume=3,afade=t=out:st=0.05:d=1.15",
        "ding": "sine=f=1320:d=0.8,afade=t=out:st=0.02:d=0.78",
        "pop": "sine=f=600:d=0.08,afade=t=out:st=0.01:d=0.07",
        "riser": "anoisesrc=d=1.5:c=white:a=0.4,highpass=f=800,afade=t=in:d=1.4,afade=t=out:st=1.4:d=0.1",
    }
    for name, src in recipes.items():
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", src, "-ar", "48000", str(d / f"{name}.wav")])
    log(f"created {len(recipes)} placeholder sfx in {d} (replace with real ones any time, same names)")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build")
    b.add_argument("stories", nargs="+")
    b.add_argument("--draft", action="store_true")
    sub.add_parser("doctor")
    sub.add_parser("cast")
    sub.add_parser("catalog")
    sub.add_parser("init-sfx")
    st = sub.add_parser("stills")
    st.add_argument("story")
    st.add_argument("--draft", action="store_true")
    a = ap.parse_args()
    if a.cmd == "doctor":
        return doctor()
    if a.cmd == "catalog":
        from scene3d import CAT
        log("sets: " + ", ".join(f"{k} ({v})" for k, v in CAT["sets"].items()))
        for k in ("times", "actions", "places", "moods", "shots", "angles", "cams"):
            log(f"{k}: {', '.join(CAT[k])}")
        log("fx: " + "; ".join(f"{k} = {v}" for k, v in CAT["fx"].items()))
        return
    if a.cmd == "stills":  # for humans/debugging: one jpg per shot middle, from the last build
        from scene3d import stills
        p = Path(os.path.expanduser(a.story))
        slug = re.sub(r"[^a-z0-9-]+", "-", p.stem.lower()).strip("-") + ("-draft" if a.draft else "")
        wd = work_dir(config())
        b = wd / "builds" / slug
        sc = load_json(b / "scene.json")
        stills(b, [s["start"] + s["dur"] / 2 for s in sc["shots"]], b / "stills")
        log(f"stills in {b / 'stills'}")
        return
    if a.cmd == "init-sfx":
        return init_sfx()
    if a.cmd == "cast":
        for n, c in characters().items():
            log(f"{n}: {c['voice']} | {c.get('look') or '(voice only)'}")
        return
    fails = 0
    for s in a.stories:
        p = Path(os.path.expanduser(s))
        if not p.exists():
            log(f"ERROR {p} not found")
            fails += 1
            continue
        try:
            fails += 0 if build(p, a.draft) else 1
        except Exception as e:  # noqa: BLE001
            log(f"ERROR {p.name}: {str(e)[:400]}")
            fails += 1
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
