"""Text-only quality checks on the finished MP4."""
import re

from common import run


def qc(out_path, expected, cfg, vis, n_words, n_caps, size=None, allowed=()):
    lines, ok = [], True

    def add(good, msg, hard=True):
        nonlocal ok
        lines.append(("PASS " if good else ("FAIL " if hard else "WARN ")) + msg)
        if not good and hard:
            ok = False

    r = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
             "stream=width,height:format=duration", "-of", "default=nw=1", str(out_path)])
    info = dict(l.split("=", 1) for l in r.stdout.split() if "=" in l)
    w, hgt, dur = int(info.get("width", 0)), int(info.get("height", 0)), float(info.get("duration", 0))
    add((w, hgt) == (size or (cfg["width"], cfg["height"])), f"size {w}x{hgt}")
    add(abs(dur - expected) < 0.6, f"duration {dur:.1f}s (voice {expected:.1f}s)")
    add(15 <= dur <= 90, "length in 15-90s range", hard=False)

    r = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(out_path), "-vf", "blackdetect=d=0.5:pix_th=0.08",
             "-af", "ebur128", "-f", "null", "-"])
    err = r.stderr
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", err)
    lufs = float(m[-1]) if m else -99
    add(abs(lufs - cfg["lufs"]) < 2, f"loudness {lufs:.1f} LUFS")
    starts = [float(x) for x in re.findall(r"black_start:([0-9.]+)", err)]
    blacks = sum(1 for s in starts if not any(a - 0.1 <= s <= b for a, b in allowed))
    add(blacks == 0, f"black stretches: {blacks}", hard=False)

    vis = vis or []
    fb = [f"{v['i'] + 1}:{v['fallback']}" for v in vis if v["fallback"] and v["fallback"] not in ("still", "draft")]
    if not vis:
        pass
    elif any(v["fallback"] == "draft" for v in vis):
        lines.append("INFO draft: placeholder visuals, no AI images or clips")
    else:
        add(not fb, "all shots have AI visuals" if not fb else f"fallback shots {', '.join(fb)}", hard=False)
    add(n_caps >= n_words * 0.9, f"captions {n_caps}/{n_words} words timed")
    return ok, lines
