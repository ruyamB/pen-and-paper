"""Adaption: teach a small model to write pen-and-paper stories, then let it draft them for free.

  python teach.py stats                      how much training data the learning loop has collected
  python teach.py export                     write dataset/sft.csv (+ pairs.csv) from builds and examples/
  python teach.py train [--model ID]         upload to Adaption and start an AutoScientist fine-tune
  python teach.py status                     check the run
  python teach.py download                   save the best checkpoint (.tgz)
  python teach.py write "<idea>" --genre G [--language hi-IN]
                                             draft stories/<slug>.json with the tuned model (0 Claude tokens)

Needs ADAPTION_API_KEY (Settings > API keys at adaptionlabs.ai). Docs: https://docs.adaptionlabs.ai
"""
import argparse
import csv
import json
import re
import sys

from common import SKILL_DIR, config, die, load_json, log, work_dir
from dataset import prompt_for

MIN_ROWS = 1000  # AutoScientist's minimum for instruction tuning; augmentation fills the gap


def ddir():
    d = work_dir(config()) / "dataset"
    d.mkdir(parents=True, exist_ok=True)
    return d


def rows():
    """SFT rows from every passing build, plus the hand-checked examples that ship with the repo."""
    out, seen = [], set()
    f = ddir() / "sft.jsonl"
    for line in (f.read_text(encoding="utf-8").splitlines() if f.exists() else []):
        r = json.loads(line)
        out.append((r["prompt"], r["completion"]))
    for p in sorted((SKILL_DIR / "examples").glob("*.json")):
        s = load_json(p)
        out.append((prompt_for(s), json.dumps(s, ensure_ascii=False)))
    uniq = []
    for p, c in out:
        if c not in seen:
            seen.add(c)
            uniq.append((p, c))
    return uniq


def pairs():
    f = ddir() / "pairs.jsonl"
    return [json.loads(l) for l in f.read_text(encoding="utf-8").splitlines()] if f.exists() else []


def export():
    d = ddir()
    r, p = rows(), pairs()
    with open(d / "sft.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["prompt", "completion"])
        w.writerows(r)
    if p:
        with open(d / "pairs.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["prompt", "chosen", "rejected"])
            w.writerows([(x["prompt"], x["chosen"], x["rejected"]) for x in p])
    log(f"OK {len(r)} story examples -> {d / 'sft.csv'}; {len(p)} rejected->fixed pairs"
        + (f" -> {d / 'pairs.csv'}" if p else ""))
    return d / "sft.csv", len(r)


def client():
    try:
        from adaption import Adaption
    except ImportError:
        die("pip install adaption")
    import os
    if not os.environ.get("ADAPTION_API_KEY"):
        die("ADAPTION_API_KEY is not set (create one at adaptionlabs.ai > Settings > API keys)")
    return Adaption()


def run_file():
    return ddir() / "adaption_run.json"


def train(model):
    path, n = export()
    c = client()
    ds = c.datasets.upload_file(str(path), name="pen-and-paper-stories", processing_mode="raw",
                                column_mapping={"prompt": "prompt", "completion": "completion"})
    c.datasets.wait_for_completion(ds.dataset_id)
    # raw upload already canonicalised the columns to prompt/completion; AutoScientist infers the rest
    kw = {"dataset_id": ds.dataset_id, "training_method": "instruction"}
    if model:
        kw["model"] = model
    if n < MIN_ROWS:  # we have tens of perfect stories, not thousands: let Adaption synthesise similar ones
        kw["augmentation_domain_rows"] = MIN_ROWS - n
    run = c.autoscientist.create(**kw)
    run_file().write_text(json.dumps({"run_id": run.id, "dataset_id": ds.dataset_id, "rows": n, "model": model}))
    log(f"OK training started: run {run.id} on {n} stories (+{kw.get('augmentation_domain_rows', 0)} augmented)")


def status():
    if not run_file().exists():
        die("no run yet: python teach.py train")
    rid = json.loads(run_file().read_text())["run_id"]
    r = client().autoscientist.get(rid)
    log(f"run {rid}: {r.status}" + (f", best win rate {r.best_win_rate}" if getattr(r, "best_win_rate", None) else ""))


def download():
    rid = json.loads(run_file().read_text())["run_id"]
    out = ddir() / "best-checkpoint.tgz"
    with client().autoscientist.with_streaming_response.download(rid) as resp:
        resp.stream_to_file(str(out))
    log(f"OK checkpoint -> {out}")


SYSTEM = """You write story.json files for the pen-and-paper video pipeline. Reply with ONE JSON object only.
Required: title, slug, genre, hook (the question shot 1 opens), payoff (shot number in the final 30%), caption,
hashtags, shots[12-18]. Optional: language, device, plants. Each shot: who, line (max 16 words; shot 1 max 11),
set, time, cast ["id:action@place!mood"], shot, cam, fx, sfx. Use only values from this catalogue:
""" + json.dumps(load_json(SKILL_DIR / "renderer" / "catalog.json"), separators=(",", ":"))


def write(idea, genre, language):
    cfg = config()
    model = cfg.get("adaption_model")
    if not model:
        die('set "adaption_model" in config.json to your tuned model id (from the Adaption app)')
    prompt = f"genre: {genre}; language: {language}; idea: {idea}"
    out = client().responses.create(model=model, instructions=SYSTEM, input=prompt)
    text = out.output_text
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        die("model did not return JSON")
    story = json.loads(m.group(0))
    story.update({"genre": genre, "idea": idea}, **({"language": language} if language != "en" else {}))
    slug = story.get("slug") or re.sub(r"[^a-z0-9]+", "-", idea.lower())[:40].strip("-")
    path = work_dir(cfg) / "stories" / f"{slug}.json"
    path.write_text(json.dumps(story, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"OK {path}  (next: python reel.py build {path.name}; ERROR lines are fixed by Claude and become training pairs)")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("stats")
    sub.add_parser("export")
    t = sub.add_parser("train")
    t.add_argument("--model", default="Qwen/Qwen3.5-4B")
    sub.add_parser("status")
    sub.add_parser("download")
    w = sub.add_parser("write")
    w.add_argument("idea")
    w.add_argument("--genre", required=True)
    w.add_argument("--language", default="en")
    a = ap.parse_args()
    if a.cmd == "stats":
        log(f"{len(rows())} story examples, {len(pairs())} rejected->fixed pairs in {ddir()}")
    elif a.cmd == "export":
        export()
    elif a.cmd == "train":
        train(a.model)
    elif a.cmd == "status":
        status()
    elif a.cmd == "download":
        download()
    elif a.cmd == "write":
        write(a.idea, a.genre, a.language)


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:
        die(str(e).splitlines()[0][:300])
