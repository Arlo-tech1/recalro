#!/usr/bin/env python3
"""Independent check of the leaderboard's questions. Shares no code with the app.

  node tools/library/leaderboard-bank.mjs --out ../leaderboards-questions.sql --check rows.json && python3 tests/leaderboard-check.py rows.json

Every calculation is worked out again from the formula itself, its stored answer must be the matching option, and no other
option may be close to right. Every printed option must show the number it stands for."""
import glob, json, math, re, sys
from collections import Counter
F = {}
for p in glob.glob("content/library/formulas/**/*.json", recursive=True):
    d = json.load(open(p)); F[d["id"]] = d
FN = dict(sin=math.sin, cos=math.cos, tan=math.tan, sqrt=math.sqrt, ln=math.log, log=math.log10, exp=math.exp, pi=math.pi, sec=lambda x: 1 / math.cos(x))
SAFE = ("lambda", "is", "in", "as", "if", "or")
def ev(e, env):
    name = lambda k: "v_" + k if k in SAFE else k
    return eval(re.sub(r"[A-Za-z_]\w*", lambda m: name(m.group(0)), e).replace("^", "**"), {"__builtins__": {}}, {**FN, **{name(k): v for k, v in env.items()}})
def shown(t):
    m = re.match(r"\$(-?[\d.\\, ]+?)(?: \\times 10\^\{(-?\d+)\})?(?:\\text|\\%|°|\$)", t)
    return float(re.sub(r"\\,|\s", "", m.group(1))) * 10 ** int(m.group(2) or 0)
bad, n = [], Counter()
for q in json.load(open(sys.argv[1])):
    f, o, a = F[q["formula"]], q["options"], q["answer"]; n[q["type"]] += 1
    if len(set(o)) != 4 or not 0 <= a <= 3: bad.append((q["id"], "needs four different options and one answer"))
    if f["review"]["state"] not in ("beta", "published"): bad.append((q["id"], "its formula isn't live"))
    if q["type"] == "calc":
        c = q["check"]; env = {}
        for v in f["vars"]:
            k = c["given"].get(v["s"], v.get("const"))
            if k is not None: env[v["s"]] = math.radians(k) if v.get("deg") else k
        # Put each option back into the original equation instead of trusting the rearranged form.
        tgt = next(v for v in f["vars"] if v["s"] == c["find"]); err = []
        for x in c["values"]:
            e = {**env, c["find"]: math.radians(x) if tgt.get("deg") else x}
            try: l, r = ev(f["lhs"], e), ev(f["rhs"], e); err.append(abs(l - r) / max(abs(l), abs(r), 1e-300))
            except (ValueError, ZeroDivisionError, OverflowError): err.append(9)
        if err[a] > 1e-9: bad.append((q["id"], f"the marked answer doesn't fit the formula ({err[a]:.2g})"))
        if min(e for i, e in enumerate(err) if i != a) < 0.005: bad.append((q["id"], "another option nearly fits"))
        for x, t in zip(c["values"], o):
            if abs(shown(t) - x) > 0.006 * abs(x): bad.append((q["id"], f"{t} is shown for {x}"))
    if q["type"] == "missing":
        gap = [v for v in f["vars"] if f'${v["tex"]}$' == o[a]]
        if len(gap) != 1 or not re.search(rf'(?<!\w){re.escape(gap[0]["s"])}(?!\w)', f["rhs"]): bad.append((q["id"], "the missing symbol isn't in the formula"))
        left = q["show"].split("=", 1)[1]
        if "boxed" not in left: bad.append((q["id"], "no gap is shown"))
    if q["type"] == "unit":
        v = [v for v in f["vars"] if f'${v["tex"]}$' in q["prompt"] and v["name"] in q["prompt"]]
        if not v or all(x["unit"] != o[a] for x in v): bad.append((q["id"], "wrong unit"))
spots = Counter(q["answer"] for q in json.load(open(sys.argv[1])))
if max(spots.values()) > 0.32 * sum(spots.values()): bad.append(("all", f"the right answer is too often in one place: {dict(spots)}"))
print(dict(n), dict(spots), "problems:", len(bad))
for b in bad[:30]: print(" ", *b)
sys.exit(1 if bad else 0)
