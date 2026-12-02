"""Extract each breast album .docx into case-NN/: source.txt (text in document
order, with [IMG n] markers where photos sit) and img-NN.<ext> files.

Only the full cases (more than 120 words) are extracted. Files are numbered by
sorted filename so the mapping back to the source document is stable; the
mapping is written to index.json, which stays in the scratchpad (it carries
patient names) and is never uploaded.
"""
import json, os, re, sys, zipfile
import docx
from docx.oxml.ns import qn

SRC = sys.argv[1]
OUT = sys.argv[2]

def body_items(document):
    """Paragraphs in order, each as (text, bold, [image rIds])."""
    for p in document.paragraphs:
        rids = []
        for blip in p._p.iter(qn("a:blip")):
            rid = blip.get(qn("r:embed"))
            if rid:
                rids.append(rid)
        text = p.text.strip()
        bold = any(r.bold for r in p.runs if r.text.strip())
        yield text, bold, rids

names = sorted(n for n in os.listdir(SRC) if n.lower().endswith(".docx") and not n.startswith("~$"))
index = []
n_case = 0
for name in names:
    path = os.path.join(SRC, name)
    d = docx.Document(path)
    words = sum(len(p.text.split()) for p in d.paragraphs)
    if words <= 120:
        index.append({"file": name, "case": None, "reason": f"short ({words} words)"})
        continue
    n_case += 1
    case_dir = os.path.join(OUT, f"case-{n_case:02d}")
    os.makedirs(case_dir, exist_ok=True)
    rels = d.part.rels
    lines, n_img = [], 0
    for text, bold, rids in body_items(d):
        if text:
            lines.append(("## " if bold and len(text) < 70 else "") + text)
        for rid in rids:
            part = rels[rid].target_part
            ext = os.path.splitext(part.partname)[1].lower() or ".bin"
            n_img += 1
            with open(os.path.join(case_dir, f"img-{n_img:02d}{ext}"), "wb") as fh:
                fh.write(part.blob)
            lines.append(f"[IMG {n_img:02d}]")
    with open(os.path.join(case_dir, "source.txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    index.append({"file": name, "case": f"case-{n_case:02d}", "words": words, "images": n_img})

with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as fh:
    json.dump(index, fh, ensure_ascii=False, indent=1)
print("cases", n_case, "skipped", sum(1 for x in index if x["case"] is None))
