# Working on pen-and-paper (for coding agents)

This file is for agents changing the **pipeline code**. Agents making **videos** follow `SKILL.md`, never read code, and can skip this file.

## Graphify: read the graph, not the files

The repo is indexed in [Graphify](https://graphify.com), and `.mcp.json` connects its MCP server. The project is built around keeping tokens low, so the same applies when you change it: **ask the graph before opening files.**

| Question | Tool |
|---|---|
| How does X work? (e.g. "how do beat cuts pick a camera variant?") | `query_graph` |
| Where is a symbol defined? | `graphify_find` |
| Who calls it? | `graphify_callers` |
| What breaks if I change it? (run before any edit) | `graphify_impact` |
| Which tests or checks cover it? | `graphify_tests_for` |
| PR review results | `review_status` |

Use grep only for exact strings. If a Graphify tool fails or the repo isn't indexed, say so and fall back to grep. The graph follows `main`, so trust the code when the two disagree.

## Map

- `scripts/reel.py` is the entry point, which flows validate → `tts.py` (Kokoro or `gnani.py`) → `scene3d.py` → `renderer/` → `assemble.py` → `qc.py` → `dataset.py`.
- `scripts/storycheck.py` holds the story rules (hook, payoff, plants, anti-slop). Any rule change also needs `reference/craft.md` updated.
- `renderer/catalog.json` is the single source of valid names. Adding a set, action, cam or fx means changing it, its implementation (`sets.js`, `avatar.js`, `scene.js`, `fx.js`), and the catalogue line in `SKILL.md`.
- `scripts/teach.py` + `scripts/dataset.py` run the Adaption learning loop.
- Lighting: a set registers `prac(...)` for every visible light; `renderer/light.js` builds key/rim/fill from them. Never add a light without a visible source.
- Motion: `avatar.js` `pose()` returns joint targets; `renderer/motion.js` springs toward them. Keep poses as targets, not absolute snaps.
- Framing: `camFor` in `renderer/scene.js` (thirds, lead room, headroom, two-shot fit, over-the-shoulder).

## Rules

- Keep `SKILL.md` short: every line there is paid for on every video.
- Script output stays to one-line PASS/FAIL/ERROR messages. Never print stack traces or progress bars.
- Every new error message names the shot and the exact fix.
