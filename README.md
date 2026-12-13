<p align="center">
  <img src="docs/assets/logo.svg" width="112" alt="pen and paper logo">
</p>

<h1 align="center">pen and paper</h1>

<p align="center"><b>One sentence in. A finished film out.</b><br>
A Claude Code skill that turns a one-line story idea into a narrated, captioned 3D vertical reel.<br>
Claude writes ~1.5k tokens of story. Free local code does everything else.</p>

<p align="center">
  <a href="https://ruyamb.github.io/pen-and-paper/"><b>Website</b></a> ·
  <a href="https://github.com/ruyamB/pen-and-paper/releases/download/v1.0/brag.mp4"><b>Demo video</b></a> ·
  <a href="https://github.com/ruyamB/pen-and-paper/releases/tag/v1.0">Sample reels</a> ·
  <a href="#install">Install</a>
</p>

<p align="center">
  <a href="https://github.com/ruyamB/pen-and-paper/releases/download/v1.0/brag.mp4"><img src="docs/assets/brag.jpg" width="760" alt="Watch the 60-second demo"></a>
</p>

<p align="center">
  <img src="docs/assets/reels/rahul-2000.jpg" width="150" alt="comedy">
  <img src="docs/assets/reels/grandpa-watch.jpg" width="150" alt="sad">
  <img src="docs/assets/reels/extra-door.jpg" width="150" alt="horror">
  <img src="docs/assets/reels/no-pocket-pal.jpg" width="150" alt="in this town">
  <img src="docs/assets/reels/no-pocket-pal-hi.jpg" width="150" alt="Hindi">
</p>
<p align="center"><sub>Comedy · Sad · Horror · "In this town…" · Hindi (Gnani). Every one was made from a single prompt, for $0.</sub></p>

---

## At a glance

| | |
|---|---|
| **You type** | `/pen-and-paper grandpa's watch stopped at 4:10` |
| **Claude writes** | one small `story.json` (~1–2k tokens): who says what, where, in which shot |
| **Local code does** | voices, 3D scenes, lighting, body physics, framing, cuts, captions, sound, loudness, QC |
| **Claude reads back** | six `PASS` lines. Never a frame, never the pipeline code |
| **You get** | a 1080×1920 MP4, ready for Reels, Shorts or TikTok |
| **It costs** | $0 in compute (Kokoro voices and the three.js render run on your machine) and ~4.2k output tokens per reel, measured |

```
/pen-and-paper in this town everyone has a pocket pal except me…
        │
        ▼
  Claude writes story.json   ← the only creative step and the only token-heavy step
        │
        ▼
  reel.py build              ← fixed local pipeline that costs no tokens
  ├─ voices: Kokoro (local, English) or Gnani (10 Indian languages, cloned voices)
  ├─ three.js 3D scenes rendered in headless Chrome
  ├─ automatic beat cuts, camera looks, color grade
  ├─ karaoke captions, SFX, ducked music, −14 LUFS
  ├─ text-only QC: PASS / FAIL lines
  └─ learning loop: every rejected→fixed story becomes Adaption training data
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

## 🏆 HackOdisha 6.0 sponsor integrations

### Gnani: the same story in 10 Indian languages, or in your own voice

Short-form story reels in India are watched in Hindi, Tamil, Telugu, Bengali and more, but every free local TTS model speaks only English. [`scripts/gnani.py`](scripts/gnani.py) adds **Gnani's Vachana TTS** as a second voice engine.

- **One field changes the language.** Add `"language": "hi-IN"` (or `bn-IN`, `ta-IN`, `te-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `pa-IN`, `gu-IN`, `hi-en` Hinglish) and write the lines in that language. Everything else in the story file stays the same: sets, cast, cuts, effects.
- **Each character keeps its own voice.** The cast's Kokoro voices map onto distinct Gnani voices (`timbre-v3.0`, where all 34 voices speak all 10 languages), so the kid, the narrator and the uncle still sound different in Hindi.
- **Voice cloning.** Add `"clone": "me.wav"` (5–30 s) to a character and it speaks in that voice, through Gnani's voice-clone embeddings, which are cached so each sample is uploaded once. Only clone voices with the speaker's consent.
- **Indic captions just work.** Captions switch to an Indic font (Nirmala UI). Gnani returns no word timestamps, so word timing is spread by word length, and the karaoke highlight stays in sync line by line.
- **Low token cost carries over.** Claude writes the Hindi lines directly in the same small JSON. There's no translation step and no extra code.

Example: [`examples/no-pocket-pal-hi.json`](examples/no-pocket-pal-hi.json), the pocket-pal reel in Hindi. Gnani has no Odia voice yet, and the validator says so plainly instead of failing silently.

### Adaption: a writer model that learns from our own quality checks

pen and paper already has a strict story checker: hook under 3 s, a payoff, a plant for every payoff, no AI clichés. Each time it rejects a story, Claude fixes it. **That fix is free, labelled training data**, and [`scripts/dataset.py`](scripts/dataset.py) keeps it.

```
Claude drafts story ──► checker: ERROR shot 2: cliché 'little did he know'
                          │                       └─ saved as REJECTED
Claude fixes one line ──► every check PASSes, video builds
                          └─ saved as CHOSEN  ──►  pairs.jsonl  (preference / DPO)
                                               └─► sft.jsonl    (idea → good story)
```

[`scripts/teach.py`](scripts/teach.py) sends that data to **Adaption AutoScientist**:

```bash
python scripts/teach.py stats       # examples and rejected→fixed pairs collected so far
python scripts/teach.py train       # upload + fine-tune (default Qwen/Qwen3.5-4B)
python scripts/teach.py status      # best win rate so far
python scripts/teach.py download    # best checkpoint .tgz, your weights
python scripts/teach.py write "a cat runs for mayor" --genre comedy   # draft with the tuned model
```

- **Live run:** AutoScientist run `cd1ac5c3-833c-46fa-94f2-5d8dc1f6b756` (Qwen/Qwen3.5-4B, 8 hand-checked stories, augmented to 1,000 rows) was started during HackOdisha 6.0 and is still training.
- We have tens of perfect stories, not thousands, so `train` asks Adaption to **augment** up to the 1,000-row minimum from our examples.
- **This closes the token loop.** Once the model is tuned, `teach.py write` drafts the story with **zero Claude tokens**. Claude, or anyone, only fixes whatever the checker still rejects, and those fixes go back into the next training run. The system keeps learning the house style: hooks, payoffs, no slop.
- Every story that builds and passes every check is recorded automatically (drafts don't count). Nothing extra has to be done to collect data.

### Graphify: the low-token rule applies to coding agents too

Making a video already costs few tokens because Claude never reads the pipeline code. Changing the pipeline shouldn't mean an agent reading 30 files either.

- [`.mcp.json`](.mcp.json) connects Graphify's hosted MCP server for everyone who opens the repo.
- [`AGENTS.md`](AGENTS.md) tells coding agents to ask the knowledge graph before opening files: `query_graph` for "how do beat cuts pick a camera variant?", `graphify_impact` before any edit, and `graphify_callers` for what depends on `catalog.json`. It also gives a map of the pipeline, plus the rule that a new set or effect must touch the catalogue, its implementation and `SKILL.md` together.

Setup: sign in at app.graphify.com → Repositories → add this repo → turn on Indexing. Then run `/mcp` in Claude Code and authenticate `graphify`.

---

## 🎥 How the renderer makes it look filmed

**Motivated lighting** ([`renderer/light.js`](renderer/light.js)). Every set registers its *practicals*, the light sources you can see in frame: street lamps, torches, the bedroom monitor, the TV, windows, ceiling panels, a bare bulb. For each shot the rig scores them at the subject's head (power over distance) and splits them by position relative to the camera:
- **Key:** the strongest practical in front of or beside the subject. It sets the light's colour, side and flicker; the abandoned house's bulb flickers on the character's face too. It is cheated toward the lens, the way film crews do, so faces stay readable.
- **Rim:** the strongest practical behind the subject. It separates them from the set, for example the golden doors at the end of the corridor, or the moon in the forest.
- **Fill:** bounce light, tinted toward the key's colour. Indoors there is no fake sun; daylight comes only through windows.

The looks (`soft`, `harsh`, `noir`, `neon`) change only the key:fill:rim ratios, never where the light comes from. `neon` puts real neon tubes in the shot, so the magenta and cyan on the face have a source.

**Body physics** ([`renderer/motion.js`](renderer/motion.js)). Characters have elbow and knee joints. Poses are targets, not positions: damped springs pull each joint toward them, with stiffness per body part, so movement has weight, a small overshoot and settling, and the head lags the body (follow-through). Other details:
- **Walking:** the knees bend through each step, the pelvis bobs, the hips sway, and the shoulders turn against the hips.
- **Standing:** idle characters shift their weight between legs.
- **Talking:** speakers nod and gesture on the actual word timings from the voice track.
- **Listening:** listeners turn toward whoever is talking.
- **Continuity:** each shot starts from the pose the character held at the end of the previous one.
- **Repeatable:** everything is re-simulated at a fixed step, so the same frame always renders the same way.

**Composition** (`camFor` in [`renderer/scene.js`](renderer/scene.js)):
- **Thirds:** eyes sit on the upper third line, and the lower third stays clear for captions.
- **Lead room:** a character looking screen-right sits on the left third and the reverse, so shot/reverse-shot pairs mirror each other.
- **Two-shots:** characters sit near the thirds lines, and the camera pulls back until nobody is cropped.
- **Over-the-shoulder:** with two people talking, some beat cuts frame the speaker past the listener's shoulder.
- **Headroom:** a check keeps the top of the head inside close-ups.
- **Wes mode** stays perfectly centred.

Framing uses a lens shift (like a tilt-shift lens), so verticals stay vertical.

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

Optional keys: `GNANI_API_KEY` for Indian languages and cloned voices; `ADAPTION_API_KEY` for training the writer model.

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
  gnani.py            Gnani Vachana TTS: Indian languages, voice cloning
  dataset.py          learning loop: rejected→fixed pairs, passing stories
  teach.py            Adaption: export, fine-tune, status, download, write
  scene3d.py          validates shots, writes scene.json, runs the renderer
  assemble.py         ffmpeg: captions (ASS karaoke), SFX, music ducking, loudness
  qc.py               text-only output checks
  visuals.py          optional paid AI mode (fal.ai)
renderer/
  render.mjs          headless Chrome (puppeteer) → frames piped to ffmpeg
  scene.js            shot player, beat cuts, camera logic
  light.js            motivated key/rim/fill rig built from each set's practical lights
  motion.js           spring physics for joints: weight, follow-through, continuity
  look.js             look ratios + post-processing shader
  sets.js avatar.js fx.js catalog.json
examples/             sample stories (incl. Hindi)
AGENTS.md, .mcp.json  Graphify knowledge-graph setup for coding agents
docs/                 landing page (GitHub Pages), logo, reel stills
```

## Licence notes

The characters are original blocky avatars drawn in code. Don't use the skill to recreate trademarked characters or logos.
