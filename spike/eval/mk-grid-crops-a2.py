"""WP-00m: annotator-2 coordinate-grid mouth crops for by-eye polygon tracing.

Absolute 1600-space coords on every grid line; 40px major step, 20px minor.
Reads from the main tree's eval/images (git-ignored jpg set).
Writes crops to /tmp/sd-e2/crops/.
"""

import os
from PIL import Image, ImageDraw

IMG_DIR = '/home/hatch/workspace/repos/smiledraft/eval/images'
OUT_DIR = '/tmp/sd-e2/crops'

# generous mouth boxes in 1600-space: (x0, y0, x1, y1), hand-estimated
CROPS = {
    1:  (520, 900, 1080, 1250),
    2:  (540, 880, 1100, 1210),
    5:  (520, 870, 1080, 1250),
    6:  (520, 860, 1100, 1200),
    7:  (520, 830, 1100, 1230),
    15: (560, 880, 1080, 1180),
    23: (600, 780, 1060, 1100),
    30: (800, 950, 1330, 1360),
}


def grid_crop(n):
    src = os.path.join(IMG_DIR, f'synthetic-{n:02d}.jpg')
    im = Image.open(src).convert('RGB')
    x0, y0, x1, y1 = CROPS[n]
    crop = im.crop((x0, y0, x1, y1))
    d = ImageDraw.Draw(crop)
    w, h = crop.size
    # minor lines every 20px (dim yellow), major every 40px (cyan w/ coord label)
    for gx in range((x0 // 20) * 20, x1 + 1, 20):
        cx = gx - x0
        if 0 <= cx < w:
            major = (gx % 40 == 0)
            d.line([(cx, 0), (cx, h)], fill=(0, 255, 255) if major else (140, 140, 0), width=2 if major else 1)
            if major:
                d.text((cx + 3, 3), str(gx), fill=(0, 255, 255))
    for gy in range((y0 // 20) * 20, y1 + 1, 20):
        cy = gy - y0
        if 0 <= cy < h:
            major = (gy % 40 == 0)
            d.line([(0, cy), (w, cy)], fill=(0, 255, 255) if major else (140, 140, 0), width=2 if major else 1)
            if major:
                d.text((3, cy + 3), str(gy), fill=(0, 255, 255))
    os.makedirs(OUT_DIR, exist_ok=True)
    dst = os.path.join(OUT_DIR, f'crop-{n:02d}.png')
    crop.save(dst)
    print('wrote', dst, crop.size)


if __name__ == '__main__':
    for n in CROPS:
        grid_crop(n)
