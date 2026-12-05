"""Prepare one batch's photos for upload.

For each case in the batch JSON: keep only the listed images, in that order;
black out the full-width top and bottom bands of radiology screenshots (where
scanners print the patient's name, ID and dates); trim the top of photos marked
cropTop or crop to a normalised box (x0,y0,x1,y1); black out per-image boxes (normalised x0,y0,x1,y1) where a name sits
outside the standard bands, or widen the bands per image; strip all metadata; resize to at most 1600 px; save as WebP.
Writes out/<case>/NN.webp and verify.jpg (every redacted or cropped image,
large enough to read any text left behind).
"""
import glob, json, os, sys
from PIL import Image, ImageDraw, ImageOps

ROOT, BATCH = sys.argv[1], sys.argv[2]
TOP, BOTTOM = 0.18, 0.18
MAX = 1600
cases = json.load(open(BATCH, encoding="utf-8"))
changed = []
for case in cases:
    src = os.path.join(ROOT, "cases", case["case"])
    out = os.path.join(ROOT, "out", case["case"])
    os.makedirs(out, exist_ok=True)
    for old in glob.glob(os.path.join(out, "*.webp")):
        os.remove(old)
    imgs = case["images"]
    crop_top = {int(k): v for k, v in imgs.get("cropTop", {}).items()}
    black_right = {int(k): v for k, v in imgs.get("blackRight", {}).items()}
    bands = {int(k): v for k, v in imgs.get("bands", {}).items()}
    boxes = {int(k): v for k, v in imgs.get("boxes", {}).items()}
    crops = {int(k): v for k, v in imgs.get("crop", {}).items()}
    for position, n in enumerate(imgs["keep"], start=1):
        path = glob.glob(os.path.join(src, f"img-{n:02d}.*"))[0]
        im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
        w, h = im.size
        if n in crops:
            x0, y0, x1, y1 = crops[n]
            im = im.crop((int(w * x0), int(h * y0), int(w * x1), int(h * y1)))
            w, h = im.size
        if n in crop_top:
            im = im.crop((0, int(h * crop_top[n]), w, h))
            w, h = im.size
        if n in imgs["radiology"]:
            top, bottom = bands.get(n, (TOP, BOTTOM))
            d = ImageDraw.Draw(im)
            d.rectangle((0, 0, w, int(h * top)), fill="black")
            d.rectangle((0, h - int(h * bottom), w, h), fill="black")
            if n in black_right:
                d.rectangle((w - int(w * black_right[n]), 0, w, h), fill="black")
        for x0, y0, x1, y1 in boxes.get(n, []):
            ImageDraw.Draw(im).rectangle((int(w * x0), int(h * y0), int(w * x1), int(h * y1)), fill="black")
        im.thumbnail((MAX, MAX))
        target = os.path.join(out, f"{position:02d}.webp")
        im.save(target, "WEBP", quality=82, method=6)  # a fresh image: no EXIF or other metadata
        if n in crop_top or n in imgs["radiology"] or n in boxes or n in crops:
            changed.append((case["case"], n, target))

if changed:
    tiles = []
    for case_id, n, target in changed:
        im = Image.open(target).convert("RGB")
        im.thumbnail((560, 560))
        tiles.append((f"{case_id} img-{n:02d}", im))
    cols = 3
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * 580, rows * 600), "white")
    draw = ImageDraw.Draw(sheet)
    for i, (label, im) in enumerate(tiles):
        x, y = (i % cols) * 580, (i // cols) * 600
        draw.text((x + 6, y + 6), label, fill="red")
        sheet.paste(im, (x + 10, y + 30))
    sheet.save(os.path.join(ROOT, "out", os.path.basename(BATCH).replace(".json", "-verify.jpg")), quality=85)
total = sum(len(glob.glob(os.path.join(ROOT, "out", c["case"], "*.webp"))) for c in cases)
size = sum(os.path.getsize(f) for c in cases for f in glob.glob(os.path.join(ROOT, "out", c["case"], "*.webp")))
print(f"images {total}, {size/1e6:.1f} MB, changed {len(changed)}")
