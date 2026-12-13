"""Import the supplied EKSU workbooks without requiring spreadsheet packages.

Usage: python tools/import-eksu-catalogue.py DIRECTORY.xlsx COURSES.xlsx
The source workbooks remain outside the repository. Data retains its original
source notes and evidence; it is not a verified complete curriculum.
"""
import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "p": "http://schemas.openxmlformats.org/package/2006/relationships"}

def workbook(filename):
    with zipfile.ZipFile(filename) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            shared = ["".join(t.text or "" for t in item.findall(".//m:t", NS)) for item in root]
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        targets = {r.get("Id"): r.get("Target").lstrip("/") for r in rels}
        sheets = {}
        for sheet in ET.fromstring(z.read("xl/workbook.xml")).findall("m:sheets/m:sheet", NS):
            target = targets[sheet.get("{%s}id" % NS["r"])]
            if not target.startswith("xl/"): target = "xl/" + target
            root = ET.fromstring(z.read(target))
            rows = []
            for row in root.findall(".//m:sheetData/m:row", NS):
                columns = {}
                for cell in row.findall("m:c", NS):
                    name = re.match(r"[A-Z]+", cell.get("r", ""))
                    if not name: continue
                    col = 0
                    for c in name.group(): col = col * 26 + ord(c) - 64
                    v = cell.find("m:v", NS)
                    inline = cell.find("m:is", NS)
                    value = v.text if v is not None and v.text is not None else "".join(x.text or "" for x in inline.findall(".//m:t", NS)) if inline is not None else ""
                    if cell.get("t") == "s" and value: value = shared[int(value)]
                    columns[col - 1] = value
                rows.append((int(row.get("r", "0")), columns))
            header = next((c for n, c in rows if n == 4), {})
            items = []
            for number, columns in rows:
                if number <= 4: continue
                record = {str(header[i]).strip(): str(value).strip() for i, value in columns.items() if header.get(i) and str(value).strip()}
                if record: items.append(record)
            sheets[sheet.get("name")] = items
        return sheets

def main():
    if len(sys.argv) != 3: raise SystemExit(__doc__)
    directory, courses = workbook(sys.argv[1]), workbook(sys.argv[2])
    result = {"reviewed": "2026-12-12", "institution": "Ekiti State University, Ado-Ekiti", "directory": directory, "courses": courses}
    out = Path("data/eksu")
    out.mkdir(parents=True, exist_ok=True)
    (out / "catalogue.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    short = {"programmes": directory.get("Programmes", []), "departments": directory.get("Departments", []),
             "futureIntake": directory.get("Future intake", []), "partTime": directory.get("Part-time degrees", [])}
    Path("auth/eksu-directory.js").write_text("/* Generated from the supplied EKSU directory; reviewed 12 December 2026. */\nwindow.RecalroEksu = " + json.dumps(short, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print("Imported", len(short["programmes"]), "programmes and", len(courses.get("Named courses", [])), "named course entries")

if __name__ == "__main__": main()
