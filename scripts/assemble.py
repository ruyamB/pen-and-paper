"""ffmpeg assembly: segments fitted to voice timing, karaoke captions, sfx, ducked music, loudness."""
from concurrent.futures import ThreadPoolExecutor

from common import SKILL_DIR, ffprobe_duration, h, run, warn

ENC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-an"]
PUNCT_BREAK = tuple(".,!?;:")


def _segment(i, v, dur, shot, cfg, build):
    W, H, fps = cfg["width"], cfg["height"], cfg["fps"]
    out = build / f"seg_{i:03d}.mp4"
    flash = ",fade=t=in:st=0:d=0.12:color=white" if shot.get("sfx") else ""
    if v["clip"]:
        cd = ffprobe_duration(v["clip"])
        r = dur / cd
        timing = f",setpts=PTS*{r:.4f}" if 1 < r <= 1.5 else (
            f",setpts=PTS*1.5,tpad=stop_mode=clone:stop_duration={dur:.3f}" if r > 1.5 else "")
        vf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps={fps}{timing}{flash}"
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(v["clip"]), "-vf", vf, "-t", f"{dur:.3f}"]
    else:
        frames = max(1, int(round(dur * fps)))
        inc = 0.18 / frames
        vf = (f"scale={W * 2}:{H * 2}:force_original_aspect_ratio=increase,crop={W * 2}:{H * 2},"
              f"zoompan=z='min(zoom+{inc:.6f},1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
              f"d={frames}:s={W}x{H}:fps={fps},setsar=1{flash}")
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(v["keyframe"]), "-vf", vf, "-t", f"{dur:.3f}"]
    run(cmd + ENC + ["-r", str(fps), str(out)])
    return out


def _ts(t):
    t = max(0.0, t)
    cs = int(round(t * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def write_ass(timeline, cfg, path):
    c = cfg["caption"]
    chunks = []
    for shot in timeline:
        cur = []
        for w in shot["words"]:
            cur.append(w)
            text = " ".join(x["w"] for x in cur)
            if len(cur) >= c["max_words"] or len(text) >= c["max_chars"] or w["w"].endswith(PUNCT_BREAK):
                chunks.append(cur)
                cur = []
        if cur:
            chunks.append(cur)
    lines = []
    for k, ch in enumerate(chunks):
        start = ch[0]["s"]
        end = ch[-1]["e"] + 0.25
        if k + 1 < len(chunks):
            end = min(end, chunks[k + 1][0]["s"])
        parts = []
        for j, w in enumerate(ch):
            nxt = ch[j + 1]["s"] if j + 1 < len(ch) else w["e"]
            dur_cs = max(1, int(round((nxt - w["s"]) * 100)))
            word = w["w"].upper() if c.get("uppercase") else (w["w"].lower() if c.get("lowercase") else w["w"])
            word = word.replace("{", "(").replace("}", ")")
            parts.append(f"{{\\k{dur_cs}}}{word}")
        lines.append(f"Dialogue: 0,{_ts(start)},{_ts(end)},Cap,,0,0,0,,{' '.join(parts)}")
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {cfg['width']}
PlayResY: {cfg['height']}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{c['font']},{c['size']},{c['highlight']},{c['base']},&H00000000,&H80000000,-1,{c.get('italic', 0)},0,0,100,100,0,0,1,{c['outline']},3,2,60,60,{c['margin_v']},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    path.write_text(head + "\n".join(lines) + "\n", encoding="utf-8")
    return sum(len(ch) for ch in chunks)


def _find_asset(folder, name):
    d = SKILL_DIR / "assets" / folder
    if not d.exists():
        return None
    files = sorted(p for p in d.iterdir() if p.suffix.lower() in (".wav", ".mp3", ".m4a", ".ogg"))
    if not files:
        return None
    if name is None:
        return None
    for p in files:
        if p.stem.lower() == str(name).lower():
            return p
    return None


def _pick_music(story):
    d = SKILL_DIR / "assets" / "music"
    files = sorted(p for p in d.iterdir() if p.suffix.lower() in (".wav", ".mp3", ".m4a", ".ogg")) if d.exists() else []
    if not files or story.get("music") == "none":
        return None
    if story.get("music"):
        return _find_asset("music", story["music"])
    return files[int(h(story.get("slug", story["title"])), 16) % len(files)]


def assemble(story, timeline, vis, cfg, build, out_path):
    shots = story["shots"]
    if vis is not None:  # AI/fal mode: fit each shot's clip, then join. 3D mode already wrote video.mp4.
        with ThreadPoolExecutor(cfg.get("parallel", 4)) as ex:
            segs = list(ex.map(lambda i: _segment(i, vis[i], timeline[i]["dur"], shots[i], cfg, build), range(len(shots))))
        (build / "concat.txt").write_text("".join(f"file '{s.name}'\n" for s in segs), encoding="utf-8")
        run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", "concat.txt", "-c", "copy", "video.mp4"], cwd=build)
    n_caps = write_ass(timeline, cfg, build / "captions.ass")
    total = sum(t["dur"] for t in timeline)

    inputs = ["-i", "video.mp4", "-i", "voice.wav"]
    fmt = "aformat=sample_rates=48000:channel_layouts=stereo"
    fc = [f"[0:v]subtitles=captions.ass[vout]", f"[1:a]{fmt},asplit=2[voice][vsc]"]
    mix = ["[voice]"]
    idx = 2
    music = _pick_music(story)
    if music:
        inputs += ["-stream_loop", "-1", "-i", str(music)]
        fc.append(f"[{idx}:a]{fmt},atrim=0:{total:.3f},volume={cfg['music_volume']},"
                  f"afade=t=out:st={max(0, total - 1.5):.3f}:d=1.5[mraw]")
        fc.append("[mraw][vsc]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[music]")
        mix.append("[music]")
        idx += 1
    else:
        fc.append("[vsc]anullsink")
    missing_sfx = set()
    for i, s in enumerate(shots):
        if not s.get("sfx"):
            continue
        p = _find_asset("sfx", s["sfx"])
        if not p:
            missing_sfx.add(s["sfx"])
            continue
        ms = int(timeline[i]["start"] * 1000)
        inputs += ["-i", str(p)]
        fc.append(f"[{idx}:a]{fmt},volume=0.7,adelay={ms}|{ms}[s{idx}]")
        mix.append(f"[s{idx}]")
        idx += 1
    fc.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:normalize=0,"
              f"loudnorm=I={cfg['lufs']}:TP=-1.5:LRA=11,aresample=48000[aout]")
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(fc),
         "-map", "[vout]", "-map", "[aout]", "-c:v", "libx264", "-preset", "medium", "-crf", "19",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
         "-t", f"{total:.3f}", str(out_path)], cwd=build)
    for m in sorted(missing_sfx):
        warn(f"sfx '{m}' not in assets/sfx, skipped")
    return {"total": total, "captions": n_caps, "music": music.name if music else None}
