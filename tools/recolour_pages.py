#!/usr/bin/env python3
"""Recolours the Mushaf page images without touching the text.

The pages drawn by build_mushaf.py hold three colours only: the white paper, the
light green of the printed decoration, and the ink. Every pixel is a mix of
these three. This program solves that mix for each pixel, replaces the paper
colour and the decoration colour, and keeps the ink share of every pixel as it
was. Shapes, positions and sizes are not changed.

    python3 tools/recolour_pages.py mushaf/p mushaf/g

For every page it stops, writing nothing more, if
  - the page is not a mix of those three colours (the model does not fit), or
  - the saved image is not exactly the computed one, or
  - the ink share read back from the saved image differs from the original's by
    more than what storing a colour as whole levels (0..255) can cause, or
  - turning the two colours back does not give the page as drawn again.

It then writes mushaf/pages.js (so that the reader shows the coloured pages)
and mushaf/COLOURED.txt (the check results and both fingerprints per page).
"""
import argparse
import hashlib
import json
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

WHITE = np.array([255.0, 255.0, 255.0])      # paper as drawn
GREEN = np.array([191.0, 232.0, 193.0])      # the decoration as drawn
INK = np.array([35.0, 31.0, 32.0])           # the ink as drawn; never changed

MODEL_LIMIT = 6.0      # largest allowed distance (0..255) between a pixel and its mix


def shares(rgb, paper, border):
    """The decoration share and the ink share of each pixel; paper is the rest.
    Also returns how far each pixel is from the nearest such mix."""
    p = rgb.astype(np.float64) - paper
    u, v = border - paper, INK - paper
    uu, uv, vv = u @ u, u @ v, v @ v
    pu, pv = p @ u, p @ v
    det = uu * vv - uv * uv
    g = np.clip((pu * vv - pv * uv) / det, 0.0, 1.0)
    k = np.clip((pv * uu - pu * uv) / det, 0.0, 1.0)
    over = np.maximum(g + k, 1.0)
    g, k = g / over, k / over
    mix = paper + g[..., None] * u + k[..., None] * v
    return g, k, np.abs(mix - rgb).max()


def read_back(rgb, paper, border):
    """The decoration share and the ink share of each pixel solved without any
    clipping, and for each of the two the largest error that rounding the three
    colour values of a pixel to whole levels can cause (half a level each)."""
    p = rgb.astype(np.float64) - paper
    u, v = border - paper, INK - paper
    uu, uv, vv = u @ u, u @ v, v @ v
    det = uu * vv - uv * uv
    for_g, for_k = (u * vv - v * uv) / det, (v * uu - u * uv) / det
    return p @ for_g, p @ for_k, 0.5 * np.abs(for_g).sum(), 0.5 * np.abs(for_k).sum()


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def one(job):
    src, dst, paper, border = job
    rgb = np.asarray(Image.open(src).convert("RGB"))
    g, k, model_error = shares(rgb, WHITE, GREEN)
    if model_error > MODEL_LIMIT:
        return {"page": src.stem, "error": f"not a mix of the three colours (off by {model_error:.1f})"}
    w = 1.0 - g - k
    out = w[..., None] * paper + g[..., None] * border + k[..., None] * INK
    out = np.clip(np.rint(out), 0, 255).astype(np.uint8)
    Image.fromarray(out).save(dst, lossless=True, quality=75, method=4)

    saved = np.asarray(Image.open(dst).convert("RGB"))
    if saved.shape != rgb.shape or not np.array_equal(saved, out):
        return {"page": src.stem, "error": "the saved image differs from the computed one"}
    # Read the shares back from the saved file. They may differ from the ones
    # used only by what rounding to whole levels causes; anything more is a fault.
    g_after, k_after, g_slack, k_slack = read_back(saved, paper, border)
    ink_change = float(np.abs(k_after - k).max())
    if ink_change > k_slack + 1e-9:
        return {"page": src.stem, "error": f"ink share changed by {ink_change:.4f} (rounding allows {k_slack:.4f})"}
    # Turn the two colours back and compare with the page as drawn.
    back = WHITE + g_after[..., None] * (GREEN - WHITE) + k_after[..., None] * (INK - WHITE)
    back_error = float(np.abs(back - rgb).max())
    back_slack = float((g_slack * np.abs(GREEN - WHITE) + k_slack * np.abs(INK - WHITE)).max())
    if back_error > model_error + back_slack + 1e-6:
        return {"page": src.stem, "error": f"turning the colours back is off by {back_error:.1f} levels"}
    return {
        "page": src.stem, "model_error": round(float(model_error), 2), "ink_change": round(ink_change, 5),
        "ink_slack": round(float(k_slack), 5), "back_error": round(back_error, 2),
        "ink_pixels": int((k > 0.5).sum()), "mask_differs": int(((k > 0.5) != (k_after > 0.5)).sum()),
        "bytes": dst.stat().st_size, "drawn_sha256": sha256(src), "coloured_sha256": sha256(dst),
        "size": [int(rgb.shape[1]), int(rgb.shape[0])],
    }


def colour(text):
    text = text.lstrip("#")
    if len(text) != 6:
        raise argparse.ArgumentTypeError("a colour is six hex digits, e.g. FCF6E6")
    return np.array([int(text[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float64)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", type=Path, help="folder of the pages as drawn (001.webp ...)")
    ap.add_argument("target", type=Path, help="folder for the coloured pages")
    ap.add_argument("--paper", type=colour, default=colour("FCF6E6"), help="new paper colour")
    ap.add_argument("--border", type=colour, default=colour("E9D6A0"), help="new decoration colour")
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()

    pages = sorted(args.source.glob("[0-9][0-9][0-9].webp"))
    if [p.stem for p in pages] != [f"{n:03d}" for n in range(1, 605)]:
        sys.exit("the source folder must hold exactly 001.webp to 604.webp")
    args.target.mkdir(parents=True, exist_ok=True)
    jobs = [(p, args.target / p.name, args.paper, args.border) for p in pages]
    with Pool(args.jobs) as pool:
        rows = pool.map(one, jobs, chunksize=8)
    bad = [r for r in rows if "error" in r]
    if bad:
        for r in bad:
            print(f"page {r['page']}: {r['error']}", file=sys.stderr)
        sys.exit("stopped: nothing was written to pages.js")
    sizes = {tuple(r["size"]) for r in rows}
    if len(sizes) != 1:
        sys.exit("stopped: the pages are not all the same size")
    width, height = sizes.pop()
    total = sum(r["bytes"] for r in rows)

    hexa = lambda c: "".join(f"{int(x):02X}" for x in c)
    root = args.target.parent
    (root / "pages.js").write_text(
        "/* Written by tools/recolour_pages.py. The Mushaf pages shown by mushaf.js. */\n"
        f'window.MUSHAF_PAGES = {{ count: 604, ext: "webp", dir: "{args.target.name}", '
        f"width: {width}, height: {height}, bytes: {total} }};\n", encoding="utf-8")
    lines = [
        "الصفحات في هذا المجلد هي صفحات المجلد p نفسها بعد تغيير لونين فقط:",
        f"لون الورق من الأبيض FFFFFF إلى {hexa(args.paper)}، ولون الزخرفة من الأخضر BFE8C1 إلى {hexa(args.border)}.",
        "النص والرسم والمقاس كما هي: نصيب الحبر في كل نقطة من كل صفحة هو نفسه قبل التلوين وبعده",
        "(في حدود تقريب اللون إلى درجات صحيحة من ٠ إلى ٢٥٥)، ولو أُعيد اللونان كما كانا لعادت الصفحة كما رُسمت",
        f"بفارق لا يزيد على {max(r['back_error'] for r in rows):.2f} درجة من ٢٥٦ في أي نقطة من أي صفحة.",
        "تحقق البرنامج tools/recolour_pages.py من ذلك صفحةً صفحة قبل كتابة هذا الملف.",
        "",
        f"The pages in {args.target.name}/ are the pages of p/ with two colours replaced: the paper",
        f"(FFFFFF to {hexa(args.paper)}) and the printed decoration (BFE8C1 to {hexa(args.border)}). Text,",
        "drawing and size are unchanged. For each page: the largest distance between a pixel",
        "and the three-colour mix (levels 0..255); the largest difference between the ink",
        "share used and the one read back from the saved file (0..1; storing a colour as",
        f"whole levels alone allows {rows[0]['ink_slack']:.5f}); the largest difference (levels 0..255)",
        "between the page as drawn and the coloured page with its two colours turned back;",
        "then the fingerprints of the drawn page and of the coloured page.",
        "",
        "page  model  ink-change  turned-back  sha256 of p/NNN.webp  ->  sha256 of the coloured page",
    ]
    lines += [f"{r['page']}  {r['model_error']:.2f}  {r['ink_change']:.5f}  {r['back_error']:.2f}  "
              f"{r['drawn_sha256']}  {r['coloured_sha256']}" for r in rows]
    (root / "COLOURED.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps({
        "pages": len(rows), "bytes": total, "size": [width, height],
        "largest_model_error": max(r["model_error"] for r in rows),
        "largest_ink_change": max(r["ink_change"] for r in rows),
        "ink_change_allowed_by_rounding": rows[0]["ink_slack"],
        "largest_turned_back_error": max(r["back_error"] for r in rows),
        "ink_pixels": sum(r["ink_pixels"] for r in rows),
        "ink_pixels_on_the_other_side_of_one_half_after": sum(r["mask_differs"] for r in rows),
    }))


if __name__ == "__main__":
    main()
