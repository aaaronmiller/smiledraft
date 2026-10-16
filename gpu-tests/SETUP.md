# GPU test scripts — RTX 4050 (6GB) · SmileDraft WP-00 decision support

Three scripts, one per candidate from the teeth-segmentation options page.
Each reads photos from `--images`, writes masks + red overlays to `out/<name>/`,
and — where `eval/labels/<stem>.json` exists — reports IoU against the
agent-produced labels (self-consistency signal on synthetic faces, same caveat
as the spike report: **not a real-accuracy claim**).

The real question each answers is on **real photos**. Drop 3–5 wide-smile
headshots into a folder (they never touch git — see .gitignore) and rerun
with `--images <that folder> --labels <empty dir>`; eyeball the overlays.

## 0. Setup (once, ~15 min)

```powershell
cd gpu-tests
python -m venv .venv; .\.venv\Scripts\activate
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements.txt

# SAM 3 only: official Meta code (not on PyPI) + gated weights
git clone https://github.com/facebookresearch/sam3.git
pip install -e sam3
hf auth login
# then open https://huggingface.co/facebook/sam3 and accept the custom SAM
# license (read it first — it is Meta's own license, not Apache/MIT).
# SAM 2.1 and EasyPortrait need no token and no license click-through.
```

VRAM notes (6GB card): `sam3.pt` is ~3.2GB of fp32 weights; torch.compile is
**off** in `test_sam3.py` (no compile-time spike); `--amp` fp16 inference is
on by default. Expect ~4–5GB peak single-image. If you OOM: close other GPU
apps first, then retry with `--amp`, then `--device cpu` (slow, works).

## 1. SAM 3 — text prompt only (the new #1 candidate)

```powershell
python test_sam3.py --prompt "teeth"
python test_sam3.py --prompt "upper teeth,lower teeth" --out out/sam3-multi
```

Answers: does a zero-box text prompt find teeth, and does the per-tooth
instance split actually materialize? Check `<stem>_instances.png` — each
colour is one detected tooth. Union mask = `<stem>_union.png`.

## 2. SAM 2.1 large — box-prompted refiner (the spec's intended path)

```powershell
# Oracle ceiling: perfect boxes from the labels — separates model quality
# from prompt quality
python test_sam21.py --box-mode label

# The real refiner path: boxes from the TS colour-seed masks
python test_sam21.py --box-mode seed --seed-dir <dir of seed PNGs>
```

Ungated, Apache-2.0, 224M params — 6× the tiny model that failed, ~6× smaller
than SAM 3. `--dilate` widens the prompt box (default 12px).

## 3. EasyPortrait — free local control (10-minute test)

```powershell
python test_easyportrait.py
```

ONNX via onnxruntime-gpu (falls back to CPU). Teeth = class 7 of 8. Auto-
downloads `segformer_b0_fp_512.onnx` from `sadzip/EasyPortrait-ONNX`.

## Reading the results

- `summary.jsonl` in each out dir: per-photo `n_instances`, `mean_score`,
  `iou`, `peak_vram_gb` — the last one tells you exactly how the 6GB card coped.
- If **SAM 3 text-only** lands clearly above the spike's 0.385 and near the
  0.88 bar on real photos, option A is settled: run SAM 3 on the laptop,
  nothing leaves the device, fal is unnecessary.
- If **SAM 2.1 oracle** is high but `seed` is low, the model is fine and the
  seed prompts are the problem — fix the colour seed, not the segmenter.
- If both are low, the gap is real and the decision is finetune-on-the-4050
  (6GB is enough for a small segmenter, weekend-scale) vs re-scoping the bar.

Drafted 2026-10-12 (Muse research pass). Scripts are syntax-checked only —
not run on a GPU here; the first run on the 4050 is the real test.
