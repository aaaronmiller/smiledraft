"""WP-00e: stage new synthetic faces + build coordinate-grid mouth crops for labelling.

Reads generated faces from /home/hatch/workspace/sd-axis2-faces/, writes
1600x1600 JPGs to eval/images/synthetic-{17..32}.jpg, then writes mouth crops
with absolute-coordinate grids to /tmp/sd-e/crops/ for by-eye polygon tracing.

Mouth bboxes below are agent-estimated from the full faces (1600-space).
"""
import os
from PIL import Image, ImageDraw

STAGE = '/home/hatch/workspace/sd-axis2-faces'
REPO = '/home/hatch/workspace/repos/smiledraft-wp00e'
IMG_DIR = os.path.join(REPO, 'eval', 'images')
CROP_DIR = '/tmp/sd-e/crops'

FILES = {
    17: 'media-generation-sd17-0-0bf48f48-38a0-49e3-b4e6-8bcc531d7fad.jpg',
    18: 'media-generation-sd18-0-2c707e9f-bf6f-4056-ad5e-66f19ccea9fc.jpg',
    19: 'media-generation-sd19-0-477ab5a5-0f75-4ee1-9a0e-fbff5d472328.jpg',
    20: 'media-generation-sd20-0-70779715-a899-42d0-acde-c816c5ebe4d1.jpg',
    21: 'media-generation-sd21-0-fdfdebbe-4e89-4d15-ba69-b2a24b787e2a.jpg',
    22: 'media-generation-sd22-0-5c7f1fc0-35de-4f33-a969-7bce95f70148.jpg',
    23: 'media-generation-sd23-0-f1a66e09-b903-4210-805b-2d03194d4f4b.jpg',
    24: 'media-generation-sd24-0-5bf2ac06-4c5f-4479-99e6-833be361cdd5.jpg',
    25: 'media-generation-sd25-0-fba25664-da58-4aae-aad5-97cdef95d7b5.jpg',
    26: 'media-generation-sd26-0-817a4b4f-e64b-4fba-b108-f1b35157dd99.jpg',
    27: 'media-generation-sd27-0-45537f72-09ab-47a7-a96e-449129d56cb1.jpg',
    28: 'media-generation-sd28-0-68b4866f-fbc6-491b-bc62-62a4e9696861.jpg',
    29: 'media-generation-sd29-0-14c5c295-c299-40f9-80fc-d5ea2db5c002.jpg',
    30: 'media-generation-sd30-0-09789bfa-af60-449c-9fdc-53874179e8f0.jpg',
    31: 'media-generation-sd31-0-a14ef32e-afd4-4784-8938-fb264796142b.jpg',
    32: 'media-generation-sd32-0-0ff98334-68ff-4cdf-a3a3-9e8c694e9f42.jpg',
}

# mouth crop boxes in 1600-space: (x0, y0, x1, y1)
CROPS = {
    17: (480, 800, 1120, 1300),
    18: (520, 880, 1080, 1220),
    19: (690, 870, 1210, 1200),
    20: (510, 870, 1090, 1180),
    21: (460, 820, 1150, 1330),
    22: (480, 840, 1100, 1200),
    23: (540, 790, 1030, 1070),
    24: (480, 900, 1140, 1260),
    25: (480, 820, 1100, 1180),
    26: (490, 900, 1110, 1230),
    27: (750, 750, 1230, 1090),
    28: (470, 800, 1130, 1300),
    29: (560, 910, 1040, 1200),
    30: (720, 920, 1200, 1330),
    31: (520, 870, 1080, 1180),
    32: (460, 900, 1160, 1410),
}


def stage_images():
    for n, fname in FILES.items():
        src = os.path.join(STAGE, fname)
        dst = os.path.join(IMG_DIR, f'synthetic-{n:02d}.jpg')
        im = Image.open(src).convert('RGB')
        if im.size != (1600, 1600):
            im = im.resize((1600, 1600), Image.LANCZOS)
        im.save(dst, 'JPEG', quality=95)
        print('staged', dst, im.size)


def grid_crop(n):
    src = os.path.join(IMG_DIR, f'synthetic-{n:02d}.jpg')
    im = Image.open(src).convert('RGB')
    x0, y0, x1, y1 = CROPS[n]
    crop = im.crop((x0, y0, x1, y1))
    d = ImageDraw.Draw(crop)
    w, h = crop.size
    step = 40
    # light grid every 40px with absolute-coordinate labels
    for gx in range((x0 // step) * step, x1 + 1, step):
        cx = gx - x0
        if 0 <= cx < w:
            d.line([(cx, 0), (cx, h)], fill=(0, 255, 255), width=1)
            d.text((cx + 2, 2), str(gx), fill=(0, 255, 255))
    for gy in range((y0 // step) * step, y1 + 1, step):
        cy = gy - y0
        if 0 <= cy < h:
            d.line([(0, cy), (w, cy)], fill=(0, 255, 255), width=1)
            d.text((2, cy + 2), str(gy), fill=(0, 255, 255))
    d.text((4, h - 16), f'synthetic-{n:02d} crop ({x0},{y0})-({x1},{y1}) step=40',
           fill=(255, 255, 0))
    os.makedirs(CROP_DIR, exist_ok=True)
    out = os.path.join(CROP_DIR, f'crop-{n:02d}.png')
    crop.save(out)
    print('crop', out)


if __name__ == '__main__':
    stage_images()
    for n in sorted(FILES):
        grid_crop(n)
