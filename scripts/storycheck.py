"""Story rules that cost no tokens: hook, payoff, Chekhov plants, and an anti-AI-slop lint."""
import re

BANNED = [
    r"little did (he|she|they|i|we) know", r"in a world where", r"here'?s the (twist|thing|kicker)", r"everything changed",
    r"(and )?that'?s when", r"a testament to", r"the silence was deafening", r"\bsuddenly\b", r"^imagine\b", r"\bdelve\b",
    r"\btapestry\b", r"\bunbeknownst\b", r"it wasn'?t just .{1,30}, it was", r"not just .{1,30}, but", r"\bin that moment\b",
    r"\bheart (pounding|racing)\b", r"\bbreath (he|she|they) didn'?t know\b", r"a (wave|rush|surge) of (emotion|relief|fear)",
    r"\bjourney\b", r"\bunravel", r"\bresonate", r"\bnavigat(e|ing) (the|life)", r"\btime stood still\b", r"\bmoral of the story\b",
    r"\blearned (a|an) (important )?lesson\b", r"\bat the end of the day\b", r"\bfelt a (pang|sense) of\b", r"\bnever be the same\b",
    r"\bsend(s)? shivers\b", r"\beyes widened\b", r"\bchill(s)? (ran|went) down\b", r"\bdid you know\b", r"\bwhispers? of\b",
]
AI_NAMES = {"elara", "lily", "max", "luna", "kai", "aria", "zara", "leo", "mia", "ethan", "sophia", "liam", "nova", "orion", "seraphina", "lyra", "aiden", "jaxon"}
EMOTION_TELL = re.compile(r"\b(felt|feel|feels|feeling) (sad|happy|angry|scared|afraid|nervous|excited|lonely|anxious|overwhelmed)\b")
TRIPLET = re.compile(r"\b(\w+), (\w+),? and (\w+)\b")


def lint(story):
    """Returns a list of 'shot N: problem' strings."""
    out = []
    names = {w.strip(".,!?").lower() for s in story["shots"] for w in s["line"].split() if w[:1].isupper()}
    for n in sorted(names & AI_NAMES):
        out.append(f"name '{n.title()}' is a generic AI name, pick a specific real-sounding one")
    qs = 0
    for i, s in enumerate(story["shots"], 1):
        line = s["line"].strip()
        low = line.lower()
        for pat in BANNED:
            m = re.search(pat, low)
            if m:
                out.append(f"shot {i}: cliché '{m.group(0)}'")
        if EMOTION_TELL.search(low):
            out.append(f"shot {i}: tells the emotion ('{EMOTION_TELL.search(low).group(0)}'), show it through action or detail")
        if TRIPLET.search(line) and len(line.split()) < 16 and s["who"] == "narrator":
            t = TRIPLET.search(line)
            if all(len(x) > 3 and x.lower().endswith(("y", "ful", "ous", "ive", "less", "ing")) for x in t.groups()):
                out.append(f"shot {i}: list-of-three adjectives")
        if line.count("—") + line.count(" - ") >= 2:
            out.append(f"shot {i}: dash chain")
        if len(line.split()) > 16:
            out.append(f"shot {i}: line has {len(line.split())} words (max 16)")
        qs = qs + 1 if line.endswith("?") and s["who"] == "narrator" else 0
        if qs >= 2:
            out.append(f"shot {i}: stacked rhetorical questions")
    return out


def structure(story):
    """Hook, payoff and Chekhov checks. Returns list of problems."""
    out, n = [], len(story["shots"])
    if not str(story.get("hook", "")).strip():
        out.append("missing 'hook': say what question shot 1 opens")
    if len(story["shots"][0]["line"].split()) > 11:
        out.append("shot 1: hook line too long (max 11 words, under 3 seconds)")
    p = story.get("payoff")
    if not isinstance(p, int) or not 1 <= p <= n:
        out.append("missing 'payoff': the shot number that answers the hook")
    elif p < max(2, int(n * 0.7)):
        out.append(f"payoff at shot {p} is too early (needs shot {max(2, int(n * 0.7))} or later)")
    for k, pl in enumerate(story.get("plants") or [], 1):
        a, b = pl.get("plant"), pl.get("payoff")
        if not (isinstance(a, int) and isinstance(b, int) and 1 <= a < b <= n):
            out.append(f"plant {k} ('{pl.get('what', '?')}'): needs plant < payoff, both shot numbers")
    return out
