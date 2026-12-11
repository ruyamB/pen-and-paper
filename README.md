# pen and paper

**A Claude Code skill that turns a one-line story idea into a finished vertical video (1080×1920 MP4) for free, while Claude writes only a ~1–2k-token story file.**

```
/pen-and-paper in this town everyone has a pocket pal except me…
        │
        ▼
  Claude writes story.json   ← the only creative step and the only token-heavy step
        │
        ▼
  reel.py build              ← fixed local pipeline that costs no tokens
  ├─ Kokoro TTS (local voices + word timestamps)
  ├─ three.js 3D scenes rendered in headless Chrome
  ├─ automatic beat cuts, camera looks, color grade
  ├─ karaoke captions, SFX, ducked music, −14 LUFS
  └─ text-only QC: PASS / FAIL lines
        │
        ▼
  out/<slug>.mp4
```

It covers any genre: comedy, "In this town…", sad, romance, horror, thriller, mystery, drama, Wes Anderson-style deadpan, slice of life and motivational.

---

## ⚡ Token optimisation: the core idea

Most "make me a video with AI" workflows burn tokens in two places:

1. **Claude writes render code for every video**: Remotion components, ffmpeg commands, scene scripts. That's thousands of output tokens, which are the most expensive kind, and they're regenerated each time.
2. **Claude looks at frames to check its work.** Every screenshot is an image in the context window, and it gets re-read on every later turn.

pen and paper removes both. **Claude is only the writer. Everything mechanical is fixed code that Claude runs but never reads.**

### The eight rules that keep it cheap

| # | Technique | What it replaces | Why it saves tokens |
|---|---|---|---|
| 1 | **Claude writes only `story.json`** (~1–2k tokens) | Writing render or edit code per video | Output tokens cost about 5× input. A story file is a fraction of a codebase. |
| 2 | **Fixed pipeline, run by one command** (`reel.py build`) | Per-video ffmpeg and render commands | The code is written once and never re-sent or re-read. |
| 3 | **Text-only QC** (`qc.py` prints ~6 PASS/FAIL lines) | Claude opening frames or screenshots | No images in context. Resolution, duration, loudness, black frames and caption sync are all measured by code. |
| 4 | **Validator with exact error lines** | Trial and error, re-reading output | `ERROR shot 4: action 'smile' unknown` means Claude fixes one field and reruns. |
| 5 | **A closed catalogue** (sets, actions, cams, fx) | Claude inventing visuals that then need debugging | Claude picks names from a list in `SKILL.md`, so there's no code to write and nothing to break. |
| 6 | **Timing comes from the audio** | Claude calculating durations and frame numbers | Kokoro's word timestamps drive cuts and captions. Claude never writes a number. |
| 7 | **Content-hash caching** (voices, renders) | Regenerating everything after a one-line fix | A rerun only redoes what changed, and the output stays short. |
| 8 | **A small, layered context** | Long instructions loaded every turn | `SKILL.md` holds just the workflow and catalogue. The craft guide (`reference/craft.md`) is read once per session. The skill runs on Sonnet (`model: sonnet` in frontmatter). |

Two more rules are enforced in `SKILL.md`: *"Do NOT write code or ffmpeg commands, and do NOT open images, frames, the MP4 or the scripts."* Claude is also told to reply with just the path, title, caption and hashtags.

### What it looks like in practice

A whole video, from Claude's side:

```text
Write  stories/no-pocket-pal.json        (~1.5k tokens out)
Bash   reel.py build no-pocket-pal.json
  ← ERROR shot 1: cast 'kid:stare!sad@left' should look like id:action@place!mood
Bash   (fix one field) reel.py build no-pocket-pal.json
  ← PASS size 1080x1920
  ← PASS duration 43.1s
  ← PASS loudness -14.4 LUFS
  ← PASS black stretches: 0
  ← PASS captions 132/132 words timed
Reply  path + caption + hashtags
```

**Measured:** inside the long session that built this skill, making one full reel took **4 steps and ~4.2k output tokens**. Most of the ~144k effective tokens for that turn came from re-reading the old conversation, not from the video work. A fresh session should come to roughly **40–60k effective tokens per video**, mostly the fixed system prompt. That figure is an estimate and has not been measured. *(Effective tokens = input + 0.1×cache read + 2×cache write + 5×output.)*

**Money:** $0. Voices run locally (Kokoro), the 3D renders on your own GPU through Chrome, and there are no API calls. An optional paid mode (`"visuals": "ai"` in `config.json`) uses fal.ai image and video models instead and needs `FAL_KEY`.

---

## Storytelling rules built in

The pipeline also enforces craft, so cheap videos aren't lazy ones.

- **Hook in the first 3 seconds.** Every story must set a `hook` (the question shot 1 opens) and a `payoff` (the shot that answers it, in the final 30%). The build fails if shot 1 is longer than 11 words or takes more than 3.3 s to say.
- **Anti-slop checks** (`storycheck.py`): the build rejects AI clichés ("little did they know", "everything changed", "suddenly", "a testament to"…), overused AI character names (Elara, Luna, Kai…), naming emotions instead of showing them, adjective triplets, stacked rhetorical questions and lines over 16 words.
- **Plants and payoffs (Chekhov's gun).** `plants` lists set-ups, and each one must come before its payoff.
- **Devices** described in `reference/craft.md`: Chekhov, Rashomon (one event told 2–3 ways), Wes Anderson deadpan, grounded horror in the style of *Shutter*, cold open, unreliable narrator, callback.
- **A cut about every 2 seconds.** The renderer splits long lines into beats by itself (punch-in, reaction, angle change, offset, dutch tilt, crash zoom), paced by genre:

| Pacing | Genres | Beat |
|---|---|---|
| `hype` | comedy, in_this_town, motivational | ~1.5 s with a punch shake |
| `standard` | drama, mystery, slice_of_life, wes | ~2 s |
| `slow` | sad, romance | ~3 s, but the camera keeps moving |
| `dread` | horror, thriller | slow, then fast cuts on scare shots |

- **Camera and light looks:** `virtual` (smooth CG orbit), `soft` (diffuse warm light, dreamy edge blur), `harsh` (one hard key, deep shadows, handheld), `noir`, `neon`. They can be set per story or per shot, and are done with lighting plus a post-processing shader (bloom, contrast, tint, vignette, grain).
- **Wes mode:** symmetric centred framing and chapter cards.

---

## Install

Requirements: Python 3.11, Node 18+, ffmpeg built with libass, and Google Chrome.

```bash
git clone https://github.com/ruyamB/pen-and-paper ~/.claude/skills/pen-and-paper
cd ~/.claude/skills/pen-and-paper
pip install -r scripts/requirements.txt
cd renderer && npm install && cd ..
python scripts/reel.py init-sfx      # generates the basic sound effects
python scripts/reel.py doctor        # checks everything
```

Optional: put royalty-free music in `assets/music/`. One track is picked per video and ducked under the voice.

## Use

In Claude Code:

```
/pen-and-paper rahul makes 2000 dollars a month and everyone is jealous
```

Or by hand:

```bash
python scripts/reel.py build examples/grandpa-watch.json            # full 1080x1920
python scripts/reel.py build examples/extra-door.json --draft       # half size, faster
python scripts/reel.py cast      # recurring characters
python scripts/reel.py catalog   # every valid set / action / cam / fx
```

Videos are written to `~/Videos/pen-and-paper/out/`. That folder is set by `work_dir` in `config.json`.

## story.json

```json
{"title":"Grandpa's Watch","slug":"grandpa-watch","genre":"sad","device":["chekhov","callback"],
 "hook":"why does a broken watch make him cry?","payoff":13,
 "plants":[{"plant":3,"payoff":13,"what":"the watch stopped at 4:10"}],
 "caption":"...","hashtags":["#story"],
 "shots":[
  {"who":"kid","line":"My grandpa wore a broken watch for eleven years.",
   "set":"apartment","time":"sunset","cast":["grandpa:sit@left","kid:stare@right"],
   "shot":"close","on":"grandpa","cam":"push_in"},
  {"who":"grandpa","line":"Ten more minutes, then you go home.",
   "set":"park","cast":["grandpa:wave@left","kid:laugh@right"],"shot":"wide","fx":["flashback"]}
 ]}
```

- `cast` entries take the form `id:action@place!mood`.
- `set`, `time` and `cast` carry over from the previous shot when left out.
- Durations are never written; they come from the voice.

The full schema and catalogue are in [SKILL.md](SKILL.md). See [examples/](examples/) for four complete stories (comedy, sad, horror, in_this_town).

## Layout

```
SKILL.md              what Claude reads: workflow + catalogue (kept short on purpose)
reference/craft.md    hooks, structure, devices, voice rules (read once per session)
config.json           pipeline settings, caption presets, optional AI mode
genres.json           genre → pacing, look, captions, voice speed
characters.json       recurring cast: Kokoro voice, pitch, avatar spec
scripts/
  reel.py             entry point: doctor | cast | catalog | init-sfx | stills | build
  storycheck.py       hook/payoff/plant structure + anti-slop lint
  tts.py              Kokoro synthesis, word timestamps, cache
  scene3d.py          validates shots, writes scene.json, runs the renderer
  assemble.py         ffmpeg: captions (ASS karaoke), SFX, music ducking, loudness
  qc.py               text-only output checks
  visuals.py          optional paid AI mode (fal.ai)
renderer/
  render.mjs          headless Chrome (puppeteer) → frames piped to ffmpeg
  scene.js            shot player, beat cuts, camera logic
  look.js             lighting looks + post-processing shader
  sets.js avatar.js fx.js catalog.json
examples/             sample stories
```

## Licence notes

The characters are original blocky avatars drawn in code. Don't use the skill to recreate trademarked characters or logos.
