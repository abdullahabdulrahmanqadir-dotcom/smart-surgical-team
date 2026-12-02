"""One contact sheet per case: every photo as a labelled tile, so each can be
checked for faces, names and report headers before anything is uploaded."""
import glob, os, sys
from PIL import Image, ImageDraw, ImageOps

ROOT = sys.argv[1]
TILE = 300
COLS = 5
for case_dir in sorted(glob.glob(os.path.join(ROOT, "case-*"))):
    files = sorted(glob.glob(os.path.join(case_dir, "img-*")))
    if not files:
        continue
    rows = (len(files) + COLS - 1) // COLS
    sheet = Image.new("RGB", (COLS * TILE, rows * (TILE + 22)), "white")
    draw = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        try:
            im = ImageOps.exif_transpose(Image.open(f)).convert("RGB")
        except Exception as error:
            im = Image.new("RGB", (TILE, TILE), "grey")
            print("unreadable", f, error)
        im.thumbnail((TILE - 6, TILE - 6))
        x, y = (i % COLS) * TILE, (i // COLS) * (TILE + 22)
        sheet.paste(im, (x + (TILE - im.width) // 2, y + 22 + (TILE - im.height) // 2))
        w, h = Image.open(f).size
        draw.text((x + 4, y + 4), f"{os.path.basename(f)}  {w}x{h}", fill="black")
    sheet.save(os.path.join(case_dir, "sheet.jpg"), quality=80)
print("ok")
