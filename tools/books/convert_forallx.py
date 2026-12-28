#!/usr/bin/env python3
"""Convert forall x: Calgary LaTeX (Part I) into Recalro book chapters (markdown that R.md renders).
Usage: python3 -I tools/books/convert_forallx.py <forallx-yyc-what.tex> <out_dir>
Writes chapter-N.md files and chapters.json (word counts, leftover macros).
Source used for content/library/books/forallx-calgary: github.com/rzach/forallx-yyc at commit
bf49bdbad28f7567e3d0283078f38bb68e30dc99, file forallx-yyc-what.tex (sha256 in book.json).
Handles that project's macros only; read every converted line against the original."""
import json, re, sys, os

src, out = sys.argv[1], sys.argv[2]
tex = open(src, encoding="utf-8").read()

# 1. comments (unescaped %) ---------------------------------------------------
tex = "\n".join(re.sub(r"(?<!\\)%.*$", "", l) for l in tex.split("\n"))

def find_group(s, i):
    """s[i] == '{' -> index after the matching '}'."""
    assert s[i] == "{", s[i:i+30]
    depth = 0
    for j in range(i, len(s)):
        if s[j] == "\\": continue
        if s[j] == "{" and (j == 0 or s[j-1] != "\\"): depth += 1
        elif s[j] == "}" and s[j-1] != "\\":
            depth -= 1
            if depth == 0: return j + 1
    raise ValueError("unbalanced")

def replace_macro(s, name, fn, nargs=1, opt=False):
    pat = re.compile(r"\\" + name + r"(?![a-zA-Z])\*?")
    pos = 0
    while True:
        m = pat.search(s, pos)
        if not m: return s
        i = m.end(); o = None
        if opt and i < len(s) and s[i] == "[":
            k = s.index("]", i); o = s[i+1:k]; i = k + 1
        args = []
        for _ in range(nargs):
            while i < len(s) and s[i] in " \t\n": i += 1
            if i >= len(s) or s[i] != "{": break
            e = find_group(s, i); args.append(s[i+1:e-1]); i = e
        if len(args) < nargs: pos = m.end(); continue
        rep = fn(*args) if not opt else fn(o, *args)
        s = s[:m.start()] + rep + s[i:]
        pos = m.start() + len(rep)

# 2. glossary entries removed; print/html switch resolved ------------------------
tex = replace_macro(tex, "newglossaryentry", lambda k, body: "", nargs=2)
tex = re.sub(r"\\ifHTMLtarget(.*?)\\else.*?\\fi", lambda m: m.group(1), tex, flags=re.S)

# 3. labels -> readable references ---------------------------------------------
labels = {}
chap_n = 0
for m in re.finditer(r"\\chapter\{([^}]*)\}\s*\\label\{([^}]*)\}|\\section\*?(?:\[[^\]]*\])?\{([^}]*)\}\s*\\label\{([^}]*)\}|\\chapter\{([^}]*)\}", tex):
    if m.group(1) or m.group(5):
        chap_n += 1
        if m.group(2): labels[m.group(2)] = f"chapter {chap_n} ({m.group(1)})"
    elif m.group(4): labels[m.group(4)] = f"the section ‘{m.group(3)}’"
for m in re.finditer(r"\\begin\{enumerate\}(.*?)\\end\{enumerate\}", tex, flags=re.S):
    for n, it in enumerate(re.finditer(r"\\item\s*\\label\{([^}]*)\}", m.group(1)), 1): labels[it.group(1)] = f"({n})"
def ref(k):
    return labels.get(k.strip(), "an earlier section")
tex = replace_macro(tex, "cref", ref); tex = replace_macro(tex, "Cref", lambda k: ref(k)[0].upper() + ref(k)[1:])

# 4. inline markup ----------------------------------------------------------------
tex = replace_macro(tex, "hyperref", lambda o, t: t, opt=True)
tex = replace_macro(tex, "footnote", lambda t: f" (Note: {t.strip()})")
for name in ("emph", "textit"): tex = replace_macro(tex, name, lambda t: f"*{t.strip()}*")
for name in ("textbf", "define"): tex = replace_macro(tex, name, lambda t: f"**{t.strip()}**")
tex = replace_macro(tex, "gls", lambda t: t)
tex = replace_macro(tex, "factoidbox", lambda t: f"\n\\begin{{factoid}}\n{t}\n\\end{{factoid}}\n")
tex = replace_macro(tex, "mbox", lambda t: t)
tex = replace_macro(tex, "label", lambda t: "")
tex = replace_macro(tex, "addtocontents", lambda a, b: "", nargs=2)
tex = re.sub(r"\\part\{[^}]*\}", "", tex)
for a, b in [(r"\texttherefore", "∴"), (r"\dots", "…"), ("``", "“"), ("''", "”"), ("---", "—"), ("--", "–"), ("~", " "), (r"\ ", " "),
             (r"\noindent", ""), (r"\medskip", ""), (r"\par ", " "), (r"\par\n", "\n"), (r"\hrulefill", ""), (r"\protect", "")]:
    tex = tex.replace(a, b)
tex = re.sub(r"(?<![a-zA-Z\\])`([^`'\n]+)'", r"‘\1’", tex)
tex = re.sub(r"\\alph\{[^}]*\}", "", tex)

# 5. block structure ---------------------------------------------------------------
tex = re.sub(r"\s*(\\begin\{[a-z*]+\}|\\end\{[a-z*]+\}|\\item(?:\[[^\]]*\])?)", r"\n\1\n", tex)
lines = [l.strip() for l in tex.split("\n")]
chapters, cur, stack = [], None, []
para, item = [], None
part_letter = 0

def emit(s=""):
    cur["md"].append(s)
def flush_para():
    global para
    if para:
        text = " ".join(para).strip()
        if text:
            inside = [e for e, _ in stack]
            if "quote" in inside: emit(f"*{text}*")
            elif "factoid" in inside: emit("> " + text)
            else: emit(text)
            emit()
        para = []
def flush_item():
    global item
    if item is None: return
    env, n, label, text = item
    text = " ".join(text).strip()
    top = stack[-1][0] if stack else ""
    if env == "earg":
        emit(f"- {'∴ ' if label else ''}{text}")
    elif env in ("factoiditems",):
        emit("> " + text)
    elif env == "itemize":
        emit(f"- {text}")
    else:  # compactlist, enumerate: numbered paragraphs keep the book's numbering
        lab = label.strip() if label and label.strip() else f"{n}."
        text = re.sub(r"\s*\\\\\s*", " / ", text).strip(" /")
        if text: emit(f"**{lab}** {text}"); emit()
        else: emit(f"**{lab}**"); emit()
    item = None

for l in lines:
    if not l: flush_para(); continue
    m = re.match(r"\\chapter\{(.*)\}$", l)
    if m:
        flush_para()
        cur = {"title": m.group(1).strip(), "md": []}; chapters.append(cur); part_letter = 0; continue
    if cur is None: continue
    m = re.match(r"\\section\*?(?:\[[^\]]*\])?\{(.*)\}$", l)
    if m: flush_para(); emit(f"## {m.group(1).strip()}"); emit(); continue
    m = re.match(r"\\paragraph\{(.*)\}(.*)$", l)
    if m: flush_para(); para.append(f"**{m.group(1).strip()}.** {m.group(2).strip()}"); continue
    if l == r"\practiceproblems": flush_para(); emit("## Practice exercises"); emit(); continue
    if l.startswith(r"\problempart"):
        flush_para(); part_letter += 1; rest = l[len(r"\problempart"):].strip()
        para.append(f"**Part {chr(64 + part_letter)}.** {rest}".strip()); continue
    m = re.match(r"\\begin\{([a-z*]+)\}$", l)
    if m:
        flush_para()
        env = m.group(1)
        if env in ("earg",) and item is not None and stack and stack[-1][0] in ("compactlist", "enumerate"):
            flush_item()
        elif item is not None: flush_item()
        stack.append([env, 0]); continue
    m = re.match(r"\\end\{([a-z*]+)\}$", l)
    if m:
        flush_para(); flush_item()
        if stack and stack[-1][0] == m.group(1): stack.pop()
        if m.group(1) in ("earg", "factoid", "factoiditems", "itemize"): emit()
        continue
    m = re.match(r"\\item(?:\[([^\]]*)\])?$", l)
    if m:
        flush_para(); flush_item()
        if stack:
            stack[-1][1] += 1
            item = (stack[-1][0], stack[-1][1], m.group(1), [])
        continue
    if item is not None: item[3].append(l)
    else: para.append(l)
flush_para(); flush_item()

os.makedirs(out, exist_ok=True)
meta = []
for n, c in enumerate(chapters, 1):
    md = re.sub(r"\n{3,}", "\n\n", "\n".join(c["md"])).strip() + "\n"
    md = re.sub(r"[ \t]+", " ", md)
    open(os.path.join(out, f"chapter-{n}.md"), "w", encoding="utf-8").write(md)
    leftovers = sorted(set(re.findall(r"\\[a-zA-Z]+", re.sub(r"\$[^$]*\$", "", md))))
    meta.append({"n": n, "title": c["title"], "words": len(md.split()), "leftover_macros": leftovers})
json.dump(meta, open(os.path.join(out, "chapters.json"), "w"), indent=1)
print(json.dumps(meta, indent=1))
