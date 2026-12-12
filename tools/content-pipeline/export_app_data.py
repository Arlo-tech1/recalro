"""Export APPROVED, VERIFIED questions into the app's on-demand data files.

Usage: python3 -I tools/content-pipeline/export_app_data.py
Reads  private-content/eksu/questions/*.json   (all extracted questions + statuses)
       private-content/eksu/approvals.json     (which papers are approved, and for what)
Writes private-content/eksu/app-data/index.json and <collection>.json

Only questions with status == "verified" from approved papers are written. Every
other record stays in the source files for academic review. The output folder is
gitignored and is served only by tools/pilot-server.js on 127.0.0.1; it is never
placed in the public app folders.
"""
import json, os, re, glob, datetime, collections

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, "private-content", "eksu", "questions")
OUT = os.path.join(ROOT, "private-content", "eksu", "app-data")
PUBLIC_OUT = os.path.join(ROOT, "data", "pastq")  # committed and deployed: papers approved with scope "public" only
APPROVALS = os.path.join(ROOT, "private-content", "eksu", "approvals.json")

def norm(t):
    return re.sub(r"[^a-z0-9]+", " ", re.sub(r"\[[^\]]*\]", "", t.lower())).strip()

def main():
    approvals = json.load(open(APPROVALS))
    approved_all = {a["collection"]: a for a in approvals["approved"]}
    export(OUT, approved_all, approvals["notice"], "private")
    public = {k: v for k, v in approved_all.items() if v["scope"] == "public"}
    export(PUBLIC_OUT, public, approvals.get("publicNotice", approvals["notice"]), "public")

def export(OUT, approved, notice, scope):
    print(f"--- {scope} export -> {os.path.relpath(OUT, ROOT)}")
    os.makedirs(OUT, exist_ok=True)
    # Remove only question files owned by the previous generated index. Other
    # static catalogues (for example paper-library.json) share this directory.
    previous_index = os.path.join(OUT, "index.json")
    if os.path.isfile(previous_index):
        previous = json.load(open(previous_index, encoding="utf-8"))
        for collection in previous.get("collections", []):
            collection_id = collection.get("id", "")
            if re.fullmatch(r"eksu-[a-z0-9-]+", collection_id):
                old_file = os.path.join(OUT, collection_id + ".json")
                if os.path.isfile(old_file): os.remove(old_file)
    if not approved: return

    papers = [json.load(open(p)) for p in sorted(glob.glob(os.path.join(SRC, "*.json")))]
    papers = [p for p in papers if p["collection"]["id"] in approved]
    # Cross-paper duplicates: the same question set again in another session. Both are
    # authentic and kept, but the similar-question engine must not offer one as "practice"
    # for the other, so each records its variants.
    keyed = collections.defaultdict(list)
    for p in papers:
        for q in p["questions"]:
            if q["status"] == "verified": keyed[(norm(q["q"]), q["concept"])].append(q["id"])

    index = {"generatedAt": datetime.datetime.now().isoformat(timespec="seconds"),
             "notice": notice, "scope": scope, "institutions": [{"id": "eksu", "name": "Ekiti State University", "short": "EKSU", "city": "Ado-Ekiti"}],
             "courses": [], "collections": []}
    courses = {}
    for p in papers:
        c = p["collection"]; qs = [q for q in p["questions"] if q["status"] == "verified"]
        cid = c["id"]; course_id = "eksu-" + c["code"].lower().replace(" ", "")
        out_qs = [{
            "id": q["id"], "collection": cid, "course": course_id, "number": q["number"],
            "topic": q["topic"], "concept": q["concept"], "difficulty": q["difficulty"], "type": "mcq",
            "q": q["q"], "options": q["options"], "answer": q["answer"],
            "explanation": {"why": q["explanation"]["why"], "wrong": q["explanation"]["wrong"]},
            "note": q["reviewNotes"],
            "variants": [x for x in keyed[(norm(q["q"]), q["concept"])] if x != q["id"]],
            "source": {"kind": "past", "verified": True, "authentic": True, "session": c["session"], "number": q["number"], "page": q["source"]["page"]},
        } for q in qs]
        json.dump({"collection": cid, "questions": out_qs}, open(os.path.join(OUT, cid + ".json"), "w"), ensure_ascii=False, separators=(",", ":"))
        topics = collections.Counter(q["topic"] for q in qs)
        index["collections"].append({
            "id": cid, "course": course_id, "institution": "eksu", "code": c["code"], "title": c["title"], "session": c["session"],
            "semester": c["sem"], "level": c["level"], "faculty": c["faculty"], "department": c["department"], "programme": c.get("programme"),
            "kind": "past", "authentic": True, "verifiedCount": len(qs), "extractedCount": c["questionCount"],
            "expectedQuestions": c.get("expectedQuestions", c["questionCount"]), "heldBack": c["questionCount"] - len(qs),
            "paperNote": c.get("paperNote", ""), "topics": dict(topics), "approval": approved[cid]["scope"],
        })
        co = courses.setdefault(course_id, {"id": course_id, "institution": "eksu", "code": c["code"], "title": c["title"], "level": c["level"],
                                             "semester": c["sem"], "faculty": c["faculty"], "department": c["department"], "collections": []})
        co["collections"].append(cid)
    for co in courses.values():
        cols = sorted([x for x in index["collections"] if x["course"] == co["id"]], key=lambda x: x["session"], reverse=True)
        co["collections"] = [x["id"] for x in cols]
        co["sessions"] = [x["session"] for x in cols]
        co["verifiedCount"] = sum(x["verifiedCount"] for x in cols)
        co["title"] = cols[0]["title"]  # most recent session's title (titles can change between sessions)
    index["courses"] = sorted(courses.values(), key=lambda x: x["code"])
    json.dump(index, open(os.path.join(OUT, "index.json"), "w"), ensure_ascii=False, indent=1)
    for co in index["courses"]:
        print(f'{co["code"]}: {co["verifiedCount"]} verified · sessions {", ".join(co["sessions"])}')
    print("total", sum(c["verifiedCount"] for c in index["courses"]))

if __name__ == "__main__":
    main()
