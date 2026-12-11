"""Free 3D visuals: validate the story's 3D fields and render the film with the three.js renderer."""
import re

from common import SKILL_DIR, load_json, run, save_json

CAT = load_json(SKILL_DIR / "renderer" / "catalog.json")
FX_TYPES = {k.split(":")[0].split("[")[0] for k in CAT["fx"]}
CAST_RE = re.compile(r"^([a-z0-9_]+)(?::([a-z_]+))?(?:@([a-z_]+))?(?:!([a-z]+))?$")


def parse_cast(s):
    m = CAST_RE.match(s.strip().lower())
    if not m:
        return None
    return {"id": m.group(1), "action": m.group(2) or "idle", "at": m.group(3), "mood": m.group(4)}


def validate3d(story, cast):
    """Fill inherited fields and return a list of short errors."""
    errs, last = [], {"set": None, "time": "day", "cast": None}
    for i, s in enumerate(story["shots"], 1):
        for k in ("set", "time"):
            s[k] = s.get(k) or last[k]
        if not s.get("cast") and last["cast"] is not None:
            s["cast"] = last["cast"]
        s.setdefault("cast", [])
        last.update(set=s["set"], time=s["time"], cast=s["cast"])
        if s["set"] not in CAT["sets"]:
            errs.append(f"shot {i}: set '{s['set']}' unknown")
        if s["time"] not in CAT["times"]:
            errs.append(f"shot {i}: time '{s['time']}' unknown")
        parsed = []
        for c in s["cast"]:
            p = parse_cast(c)
            if not p:
                errs.append(f"shot {i}: cast '{c}' should look like id:action@place!mood")
                continue
            if p["action"] in CAT["moods"] and p["action"] not in CAT["actions"]:
                p["mood"], p["action"] = p["mood"] or p["action"], "idle"  # forgiving: 'smile' -> idle with smile
            if p["action"] not in CAT["actions"]:
                errs.append(f"shot {i}: action '{p['action']}' unknown")
            if p["at"] and p["at"] not in CAT["places"]:
                errs.append(f"shot {i}: place '{p['at']}' unknown")
            if p["mood"] and p["mood"] not in CAT["moods"]:
                errs.append(f"shot {i}: mood '{p['mood']}' unknown")
            parsed.append(p)
        s["_cast"] = parsed
        for tok in str(s.get("shot", "medium")).split():
            if tok not in CAT["shots"] + CAT["angles"]:
                errs.append(f"shot {i}: shot word '{tok}' unknown")
        if s.get("cam", "static") not in CAT["cams"]:
            errs.append(f"shot {i}: cam '{s.get('cam')}' unknown")
        if s.get("look") and s["look"] not in CAT["looks"]:
            errs.append(f"shot {i}: look '{s['look']}' unknown")
        for f in s.get("fx") or []:
            if f.split(":")[0] not in FX_TYPES:
                errs.append(f"shot {i}: fx '{f}' unknown")
    if story["shots"] and not story["shots"][0].get("set"):
        errs.append("shot 1 must have a set")
    if story.get("look") and story["look"] not in CAT["looks"]:
        errs.append(f"look '{story['look']}' unknown")
    if story.get("pacing") and story["pacing"] not in CAT["pacing"]:
        errs.append(f"pacing '{story['pacing']}' unknown")
    return errs


def render3d(story, cast, cfg, timeline, build, draft, genre):
    scale = 0.5 if draft else 1.0
    W, H = int(cfg["width"] * scale) // 2 * 2, int(cfg["height"] * scale) // 2 * 2
    shots = []
    look0 = story.get("look") or genre["look"]
    sym = genre.get("symmetric", False)
    for s, t in zip(story["shots"], timeline):
        shots.append({"who": s["who"], "set": s["set"], "time": s["time"], "cast": s["_cast"], "shot": s.get("shot", "medium"),
                      "on": s.get("on"), "cam": s.get("cam") or ("symmetric" if sym else "static"), "fx": s.get("fx") or [],
                      "flash": bool(s.get("sfx")) and (story.get("pacing") or genre["pacing"]) != "slow",
                      "look": s.get("look") or look0, "start": t["start"], "dur": t["dur"], "words": t["words"]})
    chars = {k: {"avatar": v.get("avatar")} for k, v in cast.items()}
    save_json(build / "scene.json", {"fps": cfg["fps"], "width": W, "height": H, "characters": chars, "shots": shots,
                                     "pacing": story.get("pacing") or genre["pacing"], "symmetric": sym})
    r = run(["node", str(SKILL_DIR / "renderer" / "render.mjs"), str(build / "scene.json"), str(build / "video.mp4")])
    return r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "rendered", (W, H)


def stills(build, times, out_dir):
    run(["node", str(SKILL_DIR / "renderer" / "render.mjs"), str(build / "scene.json"), "-", "--stills", ",".join(f"{t:.2f}" for t in times), str(out_dir)])
