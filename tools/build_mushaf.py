#!/usr/bin/env python3
"""Turns the King Fahd Complex's digital Madinah Mushaf (Hafs, 1441 AH) into the page
images that the mosque's phone page shows.

Source: https://qurancomplex.gov.sa/mushaf-printing , file 1441-mushaf-hafs-ai.zip
(604 files, one page each, PDF-compatible vector drawings with no fonts inside).

What it does, for each of the 604 pages:
  1. draws the page with Poppler (pdftoppm) at a fixed size;
  2. cuts away only the blank paper margin, the same box for every page (mirrored for
     left and right pages, as in the printed book), and stops if anything printed
     would fall outside that box;
  3. saves the result as a lossless WebP image, so no pixel of the drawing is altered.
It then writes mushaf/pages.js (what the reader needs to know) and mushaf/SOURCE.txt
(where the pages come from and the fingerprint of every source file).
The reader shows a coloured copy of these pages: run tools/recolour_pages.py afterwards.

Usage:  build_mushaf.py <folder with the 604 .ai files> <site folder> [--zip-sha256 HEX]
Needs:  pdftoppm (Poppler), Python 3 with Pillow (WebP support).
"""
import argparse
import hashlib
import json
import multiprocessing
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageChops

PAGES = 604
RENDER_WIDTH = 1324          # whole sheet, in pixels
# The cut, measured on the sheets themselves (fractions of the sheet): the frame with its
# outer margin signs, plus a small white edge. Right-hand (odd) pages keep their signs
# on the right, left-hand (even) pages on the left.
OUT_WIDTH = 1200
LEFT_ODD = 25 / 600
LEFT_EVEN = 31 / 600
TOP = 35 / 858
OUT_HEIGHT_FRACTION = 784 / 858
WHITE_TOLERANCE = 2          # a pixel this close to white counts as blank paper


def source_name(n):
    return "%03d___Hafs39__DM.ai" % n


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def build_page(job):
    n, source_dir, out_dir = job
    source = os.path.join(source_dir, source_name(n))
    with tempfile.TemporaryDirectory() as tmp:
        stem = os.path.join(tmp, "sheet")
        subprocess.run(
            ["pdftoppm", "-png", "-scale-to-x", str(RENDER_WIDTH), "-scale-to-y", "-1",
             "-singlefile", source, stem],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        sheet = Image.open(stem + ".png").convert("RGB")
        sheet.load()
    width, height = sheet.size
    left = round((LEFT_ODD if n % 2 else LEFT_EVEN) * width)
    top = round(TOP * height)
    out_height = round(OUT_HEIGHT_FRACTION * height)
    box = (left, top, left + OUT_WIDTH, top + out_height)

    # Nothing printed may fall outside the cut.
    blank = Image.new("RGB", sheet.size, (255, 255, 255))
    printed = ImageChops.difference(sheet, blank).convert("L").point(
        lambda v: 255 if v > WHITE_TOLERANCE else 0)
    outside = printed.copy()
    outside.paste(0, box)
    if outside.getbbox() is not None:
        return {"page": n, "error": "printed area outside the cut: %r" % (outside.getbbox(),)}
    inside = printed.crop(box)
    ink = inside.histogram()[255] / float(OUT_WIDTH * out_height)

    target = os.path.join(out_dir, "p", "%03d.webp" % n)
    page = sheet.crop(box)
    # In lossless mode "quality" is only the packing effort; the pixels stay exact.
    page.save(target, "WEBP", lossless=True, quality=75, method=4)

    # The saved file must decode to exactly the pixels that were cut out.
    with Image.open(target) as check:
        if check.size != page.size or ImageChops.difference(check.convert("RGB"), page).getbbox() is not None:
            return {"page": n, "error": "saved image differs from the drawn page"}
    return {
        "page": n,
        "sheet": [width, height],
        "size": list(page.size),
        "ink": round(ink, 5),
        "bytes": os.path.getsize(target),
        "source_sha256": sha256_of(source),
        "sha256": sha256_of(target),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("source_dir")
    parser.add_argument("site_dir")
    parser.add_argument("--zip-sha256", default="", help="fingerprint of the downloaded zip, for SOURCE.txt")
    parser.add_argument("--report", default="", help="where to write the full per-page report (JSON)")
    args = parser.parse_args()

    missing = [n for n in range(1, PAGES + 1) if not os.path.isfile(os.path.join(args.source_dir, source_name(n)))]
    if missing:
        sys.exit("missing source pages: %r" % missing[:10])
    out_dir = os.path.join(args.site_dir, "mushaf")
    os.makedirs(os.path.join(out_dir, "p"), exist_ok=True)

    jobs = [(n, args.source_dir, out_dir) for n in range(1, PAGES + 1)]
    with multiprocessing.Pool(os.cpu_count() or 2) as pool:
        results = pool.map(build_page, jobs, chunksize=4)

    errors = [r for r in results if "error" in r]
    if errors:
        for r in errors[:20]:
            print("page %d: %s" % (r["page"], r["error"]), file=sys.stderr)
        sys.exit("%d page(s) failed; nothing should be published" % len(errors))

    sizes = {tuple(r["size"]) for r in results}
    if len(sizes) != 1:
        sys.exit("pages differ in size: %r" % sorted(sizes))
    width, height = sizes.pop()
    total = sum(r["bytes"] for r in results)
    emptiest = min(results, key=lambda r: r["ink"])
    if emptiest["ink"] < 0.05:
        sys.exit("page %d looks blank (printed share %.3f)" % (emptiest["page"], emptiest["ink"]))

    with open(os.path.join(out_dir, "pages.js"), "w", encoding="utf-8") as f:
        f.write("/* Written by tools/build_mushaf.py. The Mushaf pages shown by mushaf.js. */\n")
        f.write("window.MUSHAF_PAGES = { count: %d, ext: \"webp\", width: %d, height: %d, bytes: %d };\n"
                % (PAGES, width, height, total))

    with open(os.path.join(out_dir, "SOURCE.txt"), "w", encoding="utf-8") as f:
        f.write("مصحف المدينة النبوية برواية حفص عن عاصم، طبعة عام 1441هـ.\n")
        f.write("النسخة الرقمية الصادرة عن مجمع الملك فهد لطباعة المصحف الشريف بالمدينة المنورة:\n")
        f.write("https://qurancomplex.gov.sa/mushaf-printing\n")
        f.write("الملف: 1441-mushaf-hafs-ai.zip\n")
        if args.zip_sha256:
            f.write("بصمة الملف (SHA-256): %s\n" % args.zip_sha256.lower())
        f.write("\nالصور في المجلد p هي صفحات تلك النسخة كما هي: رُسمت كل صفحة من ملفها، وقُصّ الهامش\n")
        f.write("الأبيض الفارغ فقط، وحُفظت بصيغة WebP بلا فقد. لم يُغيَّر شيء من الرسم.\n")
        f.write("القارئ يعرض صفحات المجلد g: وهي هذه الصفحات نفسها بعد تغيير لون الورق ولون الزخرفة\n")
        f.write("فقط، وتفصيل ذلك والتحقق منه في الملف COLOURED.txt.\n")
        f.write("\nMadinah Mushaf (Hafs), 1441 AH edition, digital copy published by the King Fahd\n")
        f.write("Complex for the Printing of the Holy Quran. Each image in p/ is one page of that\n")
        f.write("copy, drawn from its source file, with only the blank paper margin cut away, and\n")
        f.write("stored as lossless WebP (%d x %d). Built by tools/build_mushaf.py.\n" % (width, height))
        f.write("The reader shows the pages in g/: these same pages with the paper colour and the\n")
        f.write("decoration colour replaced and nothing else (see COLOURED.txt).\n")
        f.write("\npage  sha256 of the source page file  ->  sha256 of the image\n")
        for r in results:
            f.write("%03d  %s  %s\n" % (r["page"], r["source_sha256"], r["sha256"]))

    if args.report:
        with open(args.report, "w", encoding="utf-8") as f:
            json.dump({"pages": results, "width": width, "height": height, "bytes": total}, f, indent=1)

    print("pages: %d, each %d x %d, total %d bytes (%.1f MB), largest %d, smallest %d, least printed share %.3f (page %d)"
          % (len(results), width, height, total, total / 1048576.0,
             max(r["bytes"] for r in results), min(r["bytes"] for r in results),
             emptiest["ink"], emptiest["page"]))


if __name__ == "__main__":
    main()
