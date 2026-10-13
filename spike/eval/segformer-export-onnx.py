"""WP-00i: export the SegFormer-B0 fp checkpoint to ONNX and verify it scores
identically to the torch run (per-photo IoU equality vs eval/report.json).

Run: python3 spike/eval/segformer-export-onnx.py   (from repo root)
"""
import sys, os, json, time
sys.path.insert(0, '/home/hatch/.pydeps')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import torch
from mmseg_segformer import SegformerFP

REPO = '/home/hatch/workspace/repos/smiledraft-wp00i'
PTH = os.path.join(REPO, 'eval', 'models', 'segformer-fp-1024.pth')
ONNX = os.path.join(REPO, 'eval', 'models', 'segformer-b0-fp-1024.onnx')
IMG_DIR = os.path.join(REPO, 'eval', 'images')

IMG_MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)
IMG_STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
TEETH = 7
IN_SIZE = 1024


def export():
    model = SegformerFP(num_classes=8)
    ckpt = torch.load(PTH, map_location='cpu', weights_only=False)
    model.load_state_dict(ckpt['state_dict'], strict=True)
    model.eval()
    dummy = torch.zeros(1, 3, IN_SIZE, IN_SIZE)
    try:
        torch.onnx.export(model, dummy, ONNX, input_names=['input'],
                          output_names=['logits'], opset_version=17,
                          dynamo=False)
        print('exported via legacy torch.onnx.export')
    except Exception as e:
        print('legacy export failed:', str(e)[:200], '-> trying dynamo_export')
        ep = torch.onnx.dynamo_export(model, dummy)
        ep.save(ONNX)
        print('exported via torch.onnx.dynamo_export')
    import onnx
    onnx_model = onnx.load(ONNX)
    onnx.checker.check_model(onnx_model)
    print('onnx checker OK, size MB:', round(os.path.getsize(ONNX) / 1048576, 2))


def verify():
    import importlib.util
    import onnxruntime as ort
    spec = importlib.util.spec_from_file_location(
        'segformer_run_wp00i',
        os.path.join(os.path.dirname(os.path.abspath(__file__)), 'segformer-run-wp00i.py'))
    driver = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(driver)
    compute_iou = driver.compute_iou

    with open(os.path.join(REPO, 'eval', 'report.json')) as f:
        rep = json.load(f)
    assert rep['spike'] == 'wp-00i', 'report.json is not the wp-00i report'
    ref = {p['image']: p['iou'] for p in rep['perPhoto']}
    LBL_DIR = os.path.join(REPO, 'eval', 'labels')

    sess = ort.InferenceSession(ONNX, providers=['CPUExecutionProvider'])
    in_name = sess.get_inputs()[0].name
    out_name = sess.get_outputs()[0].name
    print('onnx inputs:', [(i.name, i.shape) for i in sess.get_inputs()])
    print('onnx outputs:', [(o.name, o.shape) for o in sess.get_outputs()])

    images = sorted(f for f in os.listdir(IMG_DIR) if f.endswith('.jpg'))
    max_diff = 0.0
    per_photo = []
    for image in images:
        img = Image.open(os.path.join(IMG_DIR, image)).convert('RGB')
        W, H = img.size
        small = img.resize((IN_SIZE, IN_SIZE), Image.BILINEAR)
        x = np.asarray(small).astype(np.float32)
        x = np.ascontiguousarray((((x - IMG_MEAN) / IMG_STD).transpose(2, 0, 1))[None])
        t0 = time.time()
        logits = sess.run([out_name], {in_name: x})[0]
        dt = (time.time() - t0) * 1000
        seg = logits.argmax(axis=1)[0].astype(np.uint8)
        teeth = (seg == TEETH).astype(np.uint8)
        teeth_full = np.asarray(
            Image.fromarray(teeth * 255).resize((W, H), Image.NEAREST)) > 127
        with open(os.path.join(LBL_DIR, image.replace('.jpg', '.json'))) as f:
            label = json.load(f)
        iou = compute_iou(teeth_full.astype(np.uint8), label)
        d = abs(iou - ref[image])
        max_diff = max(max_diff, d)
        per_photo.append((image, iou, ref[image], d))
        print(f'  {image}: onnx_iou={iou:.4f} torch_iou={ref[image]:.4f} diff={d:.2e} infer={dt:.0f}ms')
    print(f'\nmax |onnx_iou - torch_iou| = {max_diff:.2e}')
    print('IDENTICAL' if max_diff < 1e-6 else 'MISMATCH — investigate')


if __name__ == '__main__':
    if not os.path.exists(ONNX):
        export()
    else:
        print('ONNX already exists:', ONNX)
    verify()
