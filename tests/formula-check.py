#!/usr/bin/env python3
"""Independent check of Formula Quest. Shares no code with the app, so it can't repeat the app's mistakes.

  node tests/e2e/answers-dump.mjs answers.json && python3 tests/formula-check.py answers.json

1. Dimensions: both sides of every formula and every rearrangement carry the same units (each base unit is
   rescaled by a random factor; a correct physical law is unaffected).
2. Rearrangements: each one gives back the values the formula started from.
3. Common mistakes: each listed wrong version really gives a different value.
4. Answers: every numeric answer the app marks as right, recalculated from the values given in the question.
5. Calculus rules: differentiated or integrated numerically."""
import glob, json, math, random, re, sys
random.seed(20261231)
F = {}
for p in sorted(glob.glob("content/library/formulas/**/*.json", recursive=True)):
    d = json.load(open(p))
    if d.get("schema") == "recalro.formula/1": F[d["id"]] = d
FN = {"sin": math.sin, "cos": math.cos, "tan": math.tan, "sqrt": math.sqrt, "ln": math.log, "log": math.log10, "exp": math.exp, "pi": math.pi,
      "asin": math.asin, "acos": math.acos, "atan": math.atan, "sec": lambda x: 1 / math.cos(x), "abs": abs}
def ev(e, env):
    env = {("v_" + k if k in FN else k): v for k, v in env.items()}
    e = re.sub(r"[A-Za-z_]\w*", lambda m: "_" + m.group(0) if m.group(0) in ("lambda", "is", "in", "as") else m.group(0), e)
    return eval(e.replace("^", "**"), {"__builtins__": {}}, {**FN, **{("_" + k if k in ("lambda", "is", "in", "as") else k): v for k, v in env.items()}})
# Base units, each with its own scale. Litres, grams, centimetres and kilojoules are kept apart from SI so that mixing them shows up.
BASE = ["m", "kg", "s", "A", "K", "mol", "L", "g", "cm", "kJ"]
D = {"N": "kg m s-2", "J": "kg m2 s-2", "W": "kg m2 s-3", "Pa": "kg m-1 s-2", "V": "kg m2 s-3 A-1", "C": "A s", "F": "A2 s4 kg-1 m-2", "Ω": "kg m2 s-3 A-2",
     "Wb": "kg m2 s-2 A-1", "T": "kg s-2 A-1", "H": "kg m2 s-2 A-2", "Hz": "s-1", "rad": "", "°": "", "%": "", "°C": "K"}
SUP = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789-")
def dims(u):
    out = dict.fromkeys(BASE, 0)
    def add(tok, sign):
        m = re.fullmatch(r"([^\d\-]+)(-?\d+)?", tok.translate(SUP)); n, p = m.group(1), int(m.group(2) or 1) * sign
        if n in BASE: out[n] += p
        else:
            for t in D[n].split():
                k = re.fullmatch(r"([A-Za-z]+)(-?\d+)?", t); out[k.group(1)] += int(k.group(2) or 1) * p
    top, _, low = (u or "").partition("/")
    for part, sign in ((top, 1), (low.strip("()"), -1)):
        for tok in filter(None, re.split(r"[·\s]", part)): add(tok, sign)
    return out
bad, n = [], dict(dims=0, solve=0, wrong=0, answers=0, calculus=0)
close = lambda a, b, t=1e-7: abs(a - b) <= t * max(1e-300, abs(a), abs(b))
def implied(e): # 2x, 3sin(x), (x)(y): write the multiplication out
    e = re.sub(r"\be\^", "exp(1)^", e)
    return re.sub(r"(\d|\))\s*(?=[A-Za-z(])", r"\1*", re.sub(r"\bx(?=\()", "x*", e))
def sample(f):
    env, seen = {}, {}
    for p in f["problems"]: # quantities without a checked range are sampled near the sizes used in the questions
        for k, g in (p.get("given") or {}).items():
            if g and (abs(g) < 1e-3 or abs(g) > 1e6): seen.setdefault(k, abs(g))
    for v in f["vars"]:
        r = f.get("range", {}).get(v["s"])
        x = v["const"] if "const" in v else random.uniform(r[0], r[1]) if r else seen[v["s"]] * random.uniform(1, 2) if v["s"] in seen else random.uniform(20, 70) if v.get("deg") else random.uniform(1.2, 6)
        env[v["s"]] = math.radians(x) if v.get("deg") else x
    return env
for id, f in F.items():
    sol = f.get("solve") or {}
    if f["kind"] == "relation" and sol:
        tgt = f["target"] if f["target"] in sol else next(iter(sol))
        ok = 0
        for _ in range(200):
            if ok >= 8: break
            env = sample(f)
            try: env[tgt] = ev(sol[tgt], env)
            except (ValueError, ZeroDivisionError, OverflowError): continue
            if isinstance(env[tgt], complex) or not math.isfinite(env[tgt]): continue
            ok += 1
            try:
                if not close(ev(f["lhs"], env), ev(f["rhs"], env), 1e-6): bad.append((id, "the solved form doesn't satisfy the formula"))
            except Exception as e: bad.append((id, f"formula: {e}"))
            for s, e in sol.items():
                n["solve"] += 1
                try:
                    if not close(ev(e, env), env[s], 1e-6): bad.append((id, f"rearranged for {s}: {ev(e, env)} not {env[s]}"))
                except ValueError: pass
            # dimensions
            scale = {b: random.uniform(.3, 3) for b in BASE}
            sc = {v["s"]: math.prod(scale[b] ** p for b, p in dims(v.get("unit")).items()) for v in f["vars"]}
            en2 = {s: x * sc[s] for s, x in env.items()}
            for s, e in sol.items():
                n["dims"] += 1
                try:
                    if not close(ev(e, en2), env[s] * sc[s], 1e-6): bad.append((id, f"units don't balance when solved for {s}"))
                except ValueError: pass
        if not ok: bad.append((id, "no usable sample"))
        for w in f["wrong"]:
            n["wrong"] += 1; diff = False
            for _ in range(30):
                env = sample(f)
                try:
                    if not close(ev(w["e"], env), ev(f["rhs"], env), 1e-3): diff = True; break
                except Exception: diff = True; break
            if not diff: bad.append((id, f"mistake {w['e']} equals the formula"))
# 4. the app's own answers
for a in json.load(open(sys.argv[1])):
    f, q = F[a["f"]], a["q"]; n["answers"] += 1
    env = {v["s"]: v["const"] for v in f["vars"] if "const" in v}; env.update(q["given"])
    deg = {v["s"] for v in f["vars"] if v.get("deg")}; env = {k: math.radians(x) if k in deg else x for k, x in env.items()}
    x = q["answer"]; env[q["find"]] = math.radians(x) if q["find"] in deg else x
    try:
        l, r = ev(f["lhs"], env), ev(f["rhs"], env)
        if not close(l, r, 1e-6) and abs(l - r) > 1e-9: bad.append((a["f"], f"answer {x} doesn't satisfy the formula: {a['prompt'][:120]}"))
    except Exception as e: bad.append((a["f"], f"{e}: {a['prompt'][:100]}"))
    unit = next(v["unit"] for v in f["vars"] if v["s"] == q["find"])
    if unit != a["unit"]: bad.append((a["f"], f"unit {a['unit']} not {unit}"))
# 5. calculus rules, done numerically
h, C = 1e-5, "maths.vault."
d = lambda g, x: (g(x + h) - g(x - h)) / (2 * h)
def rule(id, got, want):
    n["calculus"] += 1
    if not close(got, want, 1e-5): bad.append((C + id, f"{got} not {want}"))
R = lambda id: F[C + id]["rhs"]
for _ in range(20):
    x, a, k, m = (random.uniform(.3, 1.3), random.uniform(1, 4), random.uniform(.5, 2), random.choice([2, 3, 4, .5]))
    u, v = (lambda t: t ** 2 + math.sin(t)), (lambda t: math.exp(t) + 2); U = dict(u=u(x), v=v(x), du=d(u, x), dv=d(v, x))
    for id, g in dict(cos=math.cos, exp=math.exp, ln=math.log, sin=math.sin, tan=math.tan).items(): rule("derivative-" + id, ev(R("derivative-" + id), {"x": x}), d(g, x))
    rule("power-rule", ev(R("power-rule"), dict(a=a, n=m, x=x)), d(lambda t: a * t ** m, x)); rule("constant-rule", float(R("constant-rule")), 0)
    rule("product-rule", ev(R("product-rule"), U), d(lambda t: u(t) * v(t), x)); rule("quotient-rule", ev(R("quotient-rule"), U), d(lambda t: u(t) / v(t), x)); rule("sum-rule", ev(R("sum-rule"), U), d(lambda t: u(t) + v(t), x))
    rule("chain-rule", ev(R("chain-rule"), dict(yu=math.cos(u(x)), ux=d(u, x))), d(lambda t: math.sin(u(t)), x))
    for id, g in dict(cos=math.cos, reciprocal=lambda t: 1 / t, sin=math.sin).items(): rule("integral-" + id, d(lambda t: ev(R("integral-" + id), dict(x=t, C=a)), x), g(x))
    rule("integral-exp", d(lambda t: ev(R("integral-exp"), dict(k=k, x=t, C=a)), x), math.exp(k * x)); rule("integral-power", d(lambda t: ev(R("integral-power"), dict(n=m, x=t, C=a)), x), x ** m)
    # by parts: d/dx(uv - W) = u v', where W is the integral of v u'
    rule("integration-by-parts", d(lambda t: u(t) * v(t), x) - v(x) * d(u, x), u(x) * d(v, x))
# Every calculus question: the marked answer against a numerical derivative of the given function (or the reverse for integrals)
for id, f in F.items():
    for p in f.get("problems", []):
        if "ans" not in p: continue
        g, a = (p["f"], p["ans"]) if "integral" not in id and "by-parts" not in id else (p["ans"], p["f"])
        for _ in range(6):
            x = random.uniform(.3, 1.3); n["calculus"] += 1
            if not close(d(lambda t: ev(implied(g), {"x": t, "C": 0}), x), ev(implied(a), {"x": x, "C": 0}), 1e-4): bad.append((id, f"{p['f']} -> {p['ans']}"))
print(n, "problems:", len(bad))
for b in sorted(set(bad))[:60]: print(" ", *b)
sys.exit(bool(bad))
