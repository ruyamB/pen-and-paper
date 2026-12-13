---
name: pen-and-paper
description: Turn any story idea into a finished narrated vertical video (1080x1920 MP4) for free, in any genre (comedy, sad, horror, thriller, mystery, drama, romance, Wes Anderson style, "In this town", motivational). Blocky 3D characters, local AI voices, word-timed captions, automatic fast editing, camera and light looks. Use when the user says /pen-and-paper, "pen and paper", "make a reel/short/story video", or gives a story idea or a batch of them.
model: sonnet
---

# pen and paper

Your only job is writing a strong, small `story.json`. Fixed scripts do the rest (voices, 3D, cuts every ~2 s, looks, captions, sound, checks). It costs $0.

Token rules:
- Do NOT write code or ffmpeg commands, and do NOT open images, frames, the MP4 or the scripts. Run commands and read only their short output.
- Read `reference/craft.md` once per session, before the first story. Everything else is below.

`SK=~/.claude/skills/pen-and-paper`. Stories go in `~/Videos/pen-and-paper/stories/`, videos come out in `~/Videos/pen-and-paper/out/`.

## Steps
1. First run on this machine only: `python $SK/scripts/reel.py doctor`. If it prints PROBLEM lines, tell the user exactly what it printed and stop.
2. `python $SK/scripts/reel.py cast` lists the recurring characters; reuse them. Non-speaking extras can use any new id (random look). Every `who` must be in `$SK/characters.json`. To add a speaker, copy an entry and change `voice` (Kokoro: am_michael am_liam am_puck am_onyx am_echo am_fenrir af_heart af_bella af_nicole bm_george bf_emma), `pitch` (0.7-1.5) and `avatar`.
3. Write `~/Videos/pen-and-paper/stories/<slug>.json`. For a batch, write all files first.
4. `python $SK/scripts/reel.py build <file.json> [more.json ...]` (about 1 min each; `--draft` renders at half size).
5. `ERROR` lines name the exact problem (a cliché, a hook over 3 s, a missing payoff…). Fix only that and rerun; voices are cached.
6. Reply with: the MP4 path, the title, the caption and hashtags. Nothing else.

## story.json
```json
{"title":"The Goat","slug":"the-goat","genre":"comedy","device":["chekhov","callback"],
 "hook":"why does he need to return a stolen goat in one hour?","payoff":13,
 "plants":[{"plant":3,"payoff":12,"what":"the goat eats paper"}],
 "caption":"...","hashtags":["#story","#comedy"],
 "shots":[
  {"who":"rahul","line":"I have one hour to return a stolen goat.","set":"street","time":"day","cast":["rahul:run","goat_guy:stare@back"],"shot":"close low","cam":"zoom_in","sfx":"whoosh"},
  {"who":"narrator","line":"It started at a wedding.","set":"house","cast":["rahul:idle"],"shot":"wide","fx":["timeskip:6 HOURS EARLIER"]}
 ]}
```
Top level: `genre` (required): comedy, in_this_town, motivational, drama, mystery, slice_of_life, wes, sad, romance, horror, thriller. It sets the pacing, look, captions and voice speed. Optional overrides: `look`, `pacing` (hype standard slow dread), `captions` (punchy clean whisper).
Required: `hook` (the question shot 1 opens), `payoff` (the shot number that answers it, final 30%). Optional: `plants` (each plant must come before its payoff), `device`, `idea` (the user's one-line idea, verbatim: it trains the writer model).
Indian languages: set `"language"` to hi-IN, bn-IN, ta-IN, te-IN, kn-IN, ml-IN, mr-IN, pa-IN, gu-IN or hi-en, and write the lines in that language (Gnani voices; needs GNANI_API_KEY). A character with `"clone": "<5-30 s wav>"` in characters.json speaks in that cloned voice (only with the speaker's consent).

Shots: `who` + `line` (max 16 words; shot 1 max 11 words and under 3 s). `set`, `time` and `cast` carry over when you leave them out.
`cast`: up to 4 named characters plus optionally `crowd`, as `id:action@place!mood`. A speaker's mouth moves by itself. `shot`: a size plus an optional angle. `on`: who to frame. `look`: changes the look for that shot. `fx`: list. `sfx`: a sound plus a white flash.

Catalogue (the only valid values):
- sets: town_square street school classroom throne_hall(@throne) corridor bedroom park stage shop house void forest hospital office apartment rooftop car(use sit) abandoned_house cafe
- time: day sunset night. looks: virtual (smooth CG cam), soft (diffuse warm light, dreamy blur), harsh (one hard light, deep shadows, handheld), noir (B&W harsh), neon (night, magenta/cyan rim, glow)
- actions: idle talk walk walk_away walk_left walk_right run point point_up wave laugh shock sad cry angry cheer dance think whisper sit cross_arms facepalm shrug fall float bow kneel jump stare hide
- places: left right center far_left far_right back front back_left back_right throne. moods: smile grin happy neutral smug sad angry shock
- shot sizes: extreme_wide wide medium close; angles: eye low high top
- cam: static push_in pull_back zoom_in pan_left pan_right orbit tilt_up tilt_down tracking shake handheld symmetric
- fx: glow:<id>[:color] drain:<id> pillar:<id>[:color] pop:<text> scoreboard:<+500> emote:<id>:<? ! !! ... zzz <3> hearts:<id> tears:<id> sweat:<id> confetti rain smoke spotlight:<id> darken shake flash flashback glitch static slowmo card:<line1>|<line2> timeskip:<text> pov:<text>
- sfx: whoosh boom ding pop riser

Framing: use left/right for two people (front hides those behind). Effects above heads need medium or wide. Cuts inside long lines are automatic, so write one shot per line.
