"""Learning loop: every build feeds a training set for Adaption.

- A story the checker REJECTS is kept as the "rejected" half of a preference pair.
- When the same story later passes every check, it becomes the "chosen" half, and also
  a plain prompt -> story example.
Files live in <work_dir>/dataset/: sft.jsonl, pairs.jsonl, pending/<slug>.json
"""
import json
import time

from common import config, work_dir


def _dir():
    d = work_dir(config()) / "dataset"
    (d / "pending").mkdir(parents=True, exist_ok=True)
    return d


def prompt_for(story):
    """What a writer model is asked: the one-line idea plus the genre (and language)."""
    idea = story.get("idea") or story.get("hook") or story.get("title", "")
    lang = story.get("language", "en")
    return f"genre: {story.get('genre')}; language: {lang}; idea: {idea}"


def _clean(story):
    return {k: v for k, v in story.items() if not k.startswith("_")} | \
        {"shots": [{k: v for k, v in s.items() if not k.startswith("_")} for s in story.get("shots", [])]}


def record_rejected(story, slug, errors):
    try:
        (_dir() / "pending" / f"{slug}.json").write_text(
            json.dumps({"story": _clean(story), "errors": errors, "t": time.time()}, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass  # the dataset must never break a build


def record_passed(story, slug, qc_lines):
    try:
        d = _dir()
        good = json.dumps(_clean(story), ensure_ascii=False)
        row = {"prompt": prompt_for(story), "completion": good, "genre": story.get("genre"), "qc": qc_lines}
        with open(d / "sft.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
        p = d / "pending" / f"{slug}.json"
        if p.exists():
            bad = json.loads(p.read_text(encoding="utf-8"))
            pair = {"prompt": prompt_for(story), "chosen": good, "rejected": json.dumps(bad["story"], ensure_ascii=False),
                    "reason": bad["errors"][:5]}
            with open(d / "pairs.jsonl", "a", encoding="utf-8") as f:
                f.write(json.dumps(pair, ensure_ascii=False) + "\n")
            p.unlink()
    except Exception:
        pass
