"""WP-00e: render label polygons over the grid crops for visual verification."""
import json, os
from PIL import Image, ImageDraw

REPO = '/home/hatch/workspace/repos/smiledraft-wp00e'
CROP_DIR = '/tmp/sd-e/crops'
OUT_DIR = '/tmp/sd-e/verify'
os.makedirs(OUT_DIR, exist_ok=True)

CROPS = {17:(480,800,1120,1300),18:(520,880,1080,1220),19:(690,870,1210,1200),
 20:(510,870,1090,1180),21:(460,820,1150,1330),22:(480,840,1100,1200),
 23:(540,790,1030,1070),24:(480,900,1140,1260),25:(480,820,1100,1180),
 26:(490,900,1110,1230),27:(750,750,1230,1090),28:(470,800,1130,1300),
 29:(560,910,1040,1200),30:(720,920,1200,1330),31:(520,870,1080,1180),
 32:(460,900,1160,1410)}

for n in range(17, 33):
    with open(os.path.join(REPO, 'eval', 'labels', f'synthetic-{n:02d}.json')) as f:
        lab = json.load(f)
    x0, y0, x1, y1 = CROPS[n]
    im = Image.open(os.path.join(REPO, 'eval', 'images', f'synthetic-{n:02d}.jpg')).convert('RGB').crop((x0, y0, x1, y1))
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    for t in lab['teeth']:
        pts = [(p[0] - x0, p[1] - y0) for p in t['points']]
        col = (255, 0, 0, 110) if t['arch'] == 'upper' else (0, 128, 255, 110)
        d.polygon(pts, fill=col, outline=(255, 255, 0), width=2)
    im = Image.alpha_composite(im.convert('RGBA'), ov).convert('RGB')
    out = os.path.join(OUT_DIR, f'verify-{n:02d}.png')
    im.save(out)
    print('verify', out)
