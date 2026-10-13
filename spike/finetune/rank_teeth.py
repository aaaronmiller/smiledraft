"""Rank EasyPortrait v1 annotation masks by teeth-class (7) pixel fraction.

Uses fast NEAREST thumbnails; fraction is approximately preserved.
Writes ranked lists (stem, teeth_frac) for train/val splits.
"""
import csv
import glob
import os
from PIL import Image

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
# v1 annotation classes (0-8): 0 BACKGROUND, 1 PERSON, 2 SKIN, 3 LEFT_BROW,
# 4 RIGHT_BROW, 5 LEFT_EYE, 6 RIGHT_EYE, 7 LIPS, 8 TEETH.
# The face-parsing model uses 8 classes (drops PERSON): teeth = model class 7
# <- annotation class 8. Rank by ANNOTATION class 8.
TEETH_ANNOT = 8
THUMB = (180, 240)


def scan(split):
    rows = []
    paths = sorted(glob.glob(os.path.join(DATA, split, "*.png")))
    print(f"{split}: {len(paths)} masks", flush=True)
    for i, p in enumerate(paths):
        m = Image.open(p).convert("L").resize(THUMB, Image.NEAREST)
        px = m.load()
        w, h = m.size
        teeth = 0
        # count via histogram (fast C loop)
        hist = m.histogram()
        teeth = hist[TEETH_ANNOT] if TEETH_ANNOT < len(hist) else 0
        total = w * h
        rows.append((os.path.splitext(os.path.basename(p))[0], teeth / total))
        if (i + 1) % 4000 == 0:
            print(f"  {i + 1}/{len(paths)}", flush=True)
    rows.sort(key=lambda r: -r[1])
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"ranked_{split}.csv")
    with open(out, "w", newline="") as f:
        csv.writer(f).writerows(rows)
    print(f"wrote {out} ({len(rows)} rows)", flush=True)
    # summary stats
    fracs = [r[1] for r in rows]
    import statistics
    print(f"  teeth_frac: max={max(fracs):.4f} median={statistics.median(fracs):.5f} "
          f"mean={statistics.mean(fracs):.5f}", flush=True)
    print(f"  top-100 min frac: {fracs[99]:.4f} | frac>0.005: {sum(1 for x in fracs if x > 0.005)}", flush=True)


if __name__ == "__main__":
    for split in ("train", "val"):
        scan(split)
