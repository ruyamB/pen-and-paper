"""Character refs -> per-shot keyframes -> image-to-video clips, via fal. Everything cached by hash."""
import os
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from common import file_hash, h, load_json, run, save_json, warn

PALETTE = ["0x2b5876", "0x4e4376", "0x614385", "0x516395", "0x1d4350", "0x355c7d", "0x6c5b7b", "0x3a6073"]


def _fill(obj, vals):
    if isinstance(obj, dict):
        return {k: _fill(v, vals) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_fill(v, vals) for v in obj]
    if isinstance(obj, str):
        for k, v in vals.items():
            if obj == "{" + k + "}":
                return v
        return obj.format_map({k: v for k, v in vals.items() if isinstance(v, (str, int, float))})
    return obj


def _dig(d, path):
    for p in path.split("."):
        d = d[int(p)] if p.isdigit() else d[p]
    return d


class Fal:
    def __init__(self, wd, cfg):
        import fal_client
        self.fc = fal_client
        self.cfg = cfg
        self.up_path = wd / "cache" / "uploads.json"
        self.ups = load_json(self.up_path) if self.up_path.exists() else {}
        self.spent = 0.0

    def call(self, spec, vals, tries=2):
        args = _fill(spec["args"], vals)
        err = None
        for i in range(tries):
            try:
                res = self.fc.subscribe(spec["model"], arguments=args, with_logs=False)
                return _dig(res, spec["result_path"])
            except Exception as e:  # noqa: BLE001
                err = e
                time.sleep(3 * (i + 1))
        raise RuntimeError(f"{spec['model']}: {str(err)[:200]}")

    def upload(self, path):
        k = file_hash(path)
        hit = self.ups.get(k)
        if hit and time.time() - hit["t"] < 86400:
            return hit["url"]
        url = self.fc.upload_file(str(path))
        self.ups[k] = {"url": url, "t": time.time()}
        save_json(self.up_path, self.ups)
        return url


def _download(url, dest):
    tmp = dest.with_suffix(dest.suffix + ".part")
    urllib.request.urlretrieve(url, tmp)
    os.replace(tmp, dest)


def _card(dest, i, w, hgt):
    """Free placeholder keyframe for --draft or failed images: a coloured gradient card."""
    c = PALETTE[i % len(PALETTE)]
    run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
         f"gradients=s={w}x{hgt}:c0={c}:c1=0x3a3a3a:x0=0:y0=0:x1={w}:y1={hgt}:nb_colors=2",
         "-frames:v", "1", str(dest)])


def ensure_refs(names, cast, cfg, wd, fal, report):
    refs = {}
    for n in names:
        look = cast[n].get("look")
        if not look:
            continue
        p = wd / "cast" / f"{n}.png"
        if not p.exists():
            if fal is None:
                continue
            url = fal.call(cfg["image"], {"prompt": cfg["style_prefix"] + " " + cfg["ref_prompt"].format(look=look)})
            _download(url, p)
            fal.spent += cfg.get("image_price", 0)
            report["new_refs"].append(n)
        refs[n] = p
    return refs


def _shot_visual(i, shot, cast, refs, cfg, wd, fal, dur, report):
    chars = shot.get("chars")
    if chars is None:
        chars = [] if shot["who"] == "narrator" else [shot["who"]]
    chars = [c for c in chars if c in refs][:3]
    desc = "; ".join(f"{c} (reference image {k + 1}) is {cast[c]['look']}" for k, c in enumerate(chars))
    prompt = f"{cfg['style_prefix']} Scene: {shot['scene']}." + (f" Characters: {desc}. Keep their designs exactly." if desc else "")
    ref_keys = [file_hash(refs[c]) for c in chars]
    kkey = h(prompt, ref_keys, cfg["image_edit"]["model"] if chars else cfg["image"]["model"])
    key_png = wd / "cache" / "img" / f"{kkey}.png"
    out = {"i": i, "keyframe": None, "clip": None, "fallback": None}

    if fal is None:
        card = wd / "cache" / "img" / f"card_{i % len(PALETTE)}.png"
        if not card.exists():
            _card(card, i, cfg["width"], cfg["height"])
        out["keyframe"], out["fallback"] = card, "draft"
        return out

    if not key_png.exists():
        try:
            if chars:
                url = fal.call(cfg["image_edit"], {"prompt": prompt, "image_urls": [fal.upload(refs[c]) for c in chars]})
            else:
                url = fal.call(cfg["image"], {"prompt": prompt})
            _download(url, key_png)
            fal.spent += cfg.get("image_price", 0)
            report["new_images"] += 1
        except Exception as e:  # noqa: BLE001
            report["errors"].append(f"shot {i + 1} image: {e}")
            card = wd / "cache" / "img" / f"card_{i % len(PALETTE)}.png"
            if not card.exists():
                _card(card, i, cfg["width"], cfg["height"])
            out["keyframe"], out["fallback"] = card, "card"
            return out
    out["keyframe"] = key_png
    if shot.get("still"):
        out["fallback"] = "still"
        return out

    vcfg = cfg["video"]
    want = next((d for d in vcfg["durations"] if d * 1.5 >= dur), vcfg["durations"][-1])
    vprompt = f"{shot['scene']}. Camera: {shot.get('cam', 'subtle slow push in')}. {cfg['motion_suffix']}"
    ckey = h(vprompt, file_hash(key_png), vcfg["model"], want)
    clip = wd / "cache" / "clip" / f"{ckey}.mp4"
    if not clip.exists():
        try:
            url = fal.call(vcfg, {"prompt": vprompt, "image_url": fal.upload(key_png), "duration": str(want)})
            _download(url, clip)
            fal.spent += want * vcfg.get("price_per_second", 0)
            report["new_clips"] += 1
        except Exception as e:  # noqa: BLE001
            report["errors"].append(f"shot {i + 1} clip: {e}")
            out["fallback"] = "zoom"
            return out
    out["clip"] = clip
    return out


def build_visuals(story, cast, cfg, wd, timeline, draft):
    report = {"new_refs": [], "new_images": 0, "new_clips": 0, "errors": [], "spent": 0.0}
    fal = None
    if not draft:
        if not os.environ.get("FAL_KEY"):
            raise RuntimeError("FAL_KEY is not set. Set it, or build with --draft for a free preview.")
        fal = Fal(wd, cfg)
    names = sorted({c for s in story["shots"] for c in (s.get("chars") or [s["who"]])})
    refs = ensure_refs(names, cast, cfg, wd, fal, report)
    with ThreadPoolExecutor(cfg.get("parallel", 4)) as ex:
        futs = [ex.submit(_shot_visual, i, s, cast, refs, cfg, wd, fal, timeline[i]["dur"], report)
                for i, s in enumerate(story["shots"])]
        vis = [f.result() for f in futs]
    if fal:
        report["spent"] = fal.spent
    return vis, report
