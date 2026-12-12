"""Export a course-organized PDF library from the ignored EKSU source folder.

This publishes exam/past-question documents only. Exact byte duplicates are
stored once, while separate scans remain available. Inventory rows marked with
personal information are excluded entirely.
"""
import hashlib
import json
import os
import shutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SOURCE = os.path.join(ROOT, "the-pdf")
INVENTORY = os.path.join(ROOT, "private-content", "eksu", "inventory.json")
DEST = os.path.join(ROOT, "past-papers")
CATALOG = os.path.join(ROOT, "data", "pastq", "paper-library.json")

INCLUDED_TYPES = {
    "Past exam paper (photo scan)",
    "Exam paper + worked answers",
    "Exam paper + solutions",
    "Exam paper compilation",
    "Exam paper fragment (no header)",
    "Test + answers",
    "Test paper",
    "Study/prep questions (typed)",
}
QUALITY = {"Good": 0, "Fair": 1, "Poor": 2, "Unreadable": 3}


def main():
    rows = json.load(open(INVENTORY, encoding="utf-8"))
    blocked = {r["sha"] for r in rows if "PRIVACY:" in r.get("notes", "")}
    selected = [r for r in rows if r.get("type") in INCLUDED_TYPES and r["sha"] not in blocked]
    grouped = {}
    for row in selected:
        grouped.setdefault(row["sha"], []).append(row)

    os.makedirs(DEST, exist_ok=True)
    for name in os.listdir(DEST):
        if name.endswith(".pdf"):
            os.remove(os.path.join(DEST, name))

    papers = []
    for sha, variants in sorted(grouped.items(), key=lambda item: min(x["file"].lower() for x in item[1])):
        variants.sort(key=lambda x: (QUALITY.get(x.get("quality"), 9), "DUPLICATE CONTENT" in x.get("notes", ""), x["file"].lower()))
        source = os.path.join(SOURCE, variants[0]["file"])
        digest = hashlib.sha256(open(source, "rb").read()).hexdigest()
        filename = f"{digest}.pdf"
        shutil.copyfile(source, os.path.join(DEST, filename))
        row = variants[0]
        papers.append({
            "id": digest,
            "code": row.get("code") or "Course code unconfirmed",
            "title": row.get("title") or "Past questions",
            "level": row.get("level"),
            "semester": row.get("sem"),
            "session": row.get("session"),
            "kind": row["type"],
            "quality": row.get("quality"),
            "pages": row.get("pages"),
            "copies": len(variants),
            "notes": row.get("notes", ""),
            "file": f"/past-papers/{filename}",
        })

    catalog = {
        "generatedAt": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "institution": "Ekiti State University (EKSU)",
        "papers": papers,
        "excluded": {"personalInformation": len(blocked), "exactDuplicateCopies": len(selected) - len(grouped)},
    }
    with open(CATALOG, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"Exported {len(papers)} unique past-paper PDFs ({sum(os.path.getsize(os.path.join(DEST, p['file'].split('/')[-1])) for p in papers) / 1048576:.1f} MB).")
    print(f"Excluded {catalog['excluded']['personalInformation']} source groups flagged for personal information.")
    print(f"Skipped {catalog['excluded']['exactDuplicateCopies']} exact duplicate copies.")


if __name__ == "__main__":
    main()
