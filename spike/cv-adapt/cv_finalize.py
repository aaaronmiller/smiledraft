"""WP-00k: build the final CV report from trained fold checkpoints.

For each fold: loads the best-held-out-epoch checkpoint and the final-epoch
checkpoint, computes per-photo teeth IoU on the HELD-OUT fold, and compares
against the committed wp-00e zero-shot numbers (eval/report.json, ONNX).
Writes eval/report-wp-00k.json. Never touches eval/report.json.

Usage: cv_finalize.py   (run after both cv_train.py folds complete)
"""
import json
import os
import sys
import time

REPO = "/home/hatch/workspace/repos/smiledraft-wp00k"
sys.path.insert(0, os.path.join(REPO, "spike", "cv-adapt"))
from cv_train import (get_model, freeze_backbone, eval_fold, FOLD_RANGES,  # noqa: E402
                      CKPT_DIR, IMG_MEAN, IMG_STD, IN_SIZE, TEETH, stem)

import torch
import numpy as np

VENV = "/home/hatch/workspace/repos/smiledraft/spike/finetune/.venv/bin/python"
assert os.path.exists(VENV), "run with the finetune venv python"


def main():
    torch.set_num_threads(2)
    torch.set_num_interop_threads(2)

    with open(os.path.join(REPO, "eval", "report.json")) as f:
        zs = json.load(f)
    assert zs["spike"] == "wp-00e", "zero-shot baseline must be the wp-00e report"
    zs_iou = {p["image"].replace(".jpg", ""): p["iou"] for p in zs["perPhoto"]}

    model = get_model()
    freeze_backbone(model)

    folds = {}
    for train_fold in ("A", "B"):
        test_fold = "B" if train_fold == "A" else "A"
        with open(os.path.join(CKPT_DIR, f"cv_fold{train_fold}_curve.json")) as f:
            curve = json.load(f)
        scored = [e for e in curve if "heldout_mean" in e]
        best = max(scored, key=lambda e: e["heldout_mean"])
        final = curve[-1]

        out = {"train": sorted(FOLD_RANGES[train_fold]),
               "test": sorted(FOLD_RANGES[test_fold]),
               "curve": curve,
               "best_epoch": best["epoch"],
               "final_epoch": final["epoch"],
               "checkpoints": {}}
        for tag, ep in (("best", best["epoch"]), ("final", final["epoch"])):
            ckpt = os.path.join(CKPT_DIR, f"cv_fold{train_fold}_ep{ep}.pt")
            state = torch.load(ckpt, map_location="cpu", weights_only=True)
            model.load_state_dict(state, strict=True)
            mean, ious = eval_fold(model, test_fold)
            per = []
            for n, iou in zip(sorted(FOLD_RANGES[test_fold]), ious):
                s = stem(n)
                z = zs_iou[s]
                per.append({"face": s, "iou": round(iou, 4),
                            "zero_shot": round(z, 4),
                            "delta": round(iou - z, 4)})
            out["checkpoints"][tag] = {
                "epoch": ep, "ckpt": os.path.basename(ckpt),
                "heldout_mean": round(mean, 4), "per_photo": per}
        folds[train_fold] = out

    # combined summary
    comb = {}
    for tag in ("best", "final"):
        all_d = []
        for train_fold in ("A", "B"):
            all_d += folds[train_fold]["checkpoints"][tag]["per_photo"]
        zs_mean = sum(p["zero_shot"] for p in all_d) / len(all_d)
        cv_mean = sum(p["iou"] for p in all_d) / len(all_d)
        comb[tag] = {"heldout_mean": round(cv_mean, 4),
                     "zero_shot_mean": round(zs_mean, 4),
                     "delta": round(cv_mean - zs_mean, 4),
                     "n": len(all_d)}

    report = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()),
        "spike": "wp-00k",
        "note": ("Synthetic faces + agent-produced labels: IoU is a self-consistency "
                 "signal, NOT a real accuracy claim. The 0.88-on-real-photos gate must "
                 "be re-run by the owner with real fixtures. Held-out faces were never "
                 "seen in training within each fold."),
        "method": {
            "model": "EasyPortrait FPN+ResNet50 (onnx2torch of fpn_resnet50_fp_512.onnx)",
            "adaptation": ("freeze ResNet50 backbone; finetune segmentation head "
                           "(neck+scale_heads+conv_seg, 4.97M params); weighted CE "
                           "(teeth x4) + 0.5*teeth-Dice (wp-00d recipe); AdamW lr=1e-4"),
            "augmentation": ("hflip p=0.5, scale U(0.92,1.08), translate U(-64,64)px, "
                             "brightness U(0.85,1.15), contrast U(0.85,1.15)"),
            "targets": ("teeth pixels from agent-traced polygons (class 7); all other "
                        "pixels = base model's own argmax (self-distillation)"),
            "data": "32 synthetic faces only; NO EasyPortrait training data",
            "folds": "A=train 01-16/test 17-32, B=train 17-32/test 01-16",
        },
        "zero_shot_baseline": {
            "source": "eval/report.json (spike=wp-00e, ONNX, committed)",
            "foldA_mean": 0.6152, "foldB_mean": 0.4772, "overall": 0.5462},
        "folds": folds,
        "combined": comb,
    }
    out_path = os.path.join(REPO, "eval", "report-wp-00k.json")
    with open(out_path, "w") as f:
        json.dump(report, f, indent=2)

    print("=== WP-00k cross-validation results (held-out) ===")
    for train_fold in ("A", "B"):
        test_fold = "B" if train_fold == "A" else "A"
        f = folds[train_fold]
        for tag in ("best", "final"):
            c = f["checkpoints"][tag]
            zsm = sum(p["zero_shot"] for p in c["per_photo"]) / len(c["per_photo"])
            print(f"train {train_fold} -> test {test_fold} [{tag} ep{c['epoch']}]: "
                  f"held-out mean={c['heldout_mean']:.4f} vs zero-shot {zsm:.4f} "
                  f"(delta {c['heldout_mean']-zsm:+.4f})")
    for tag in ("best", "final"):
        c = comb[tag]
        print(f"COMBINED [{tag}]: held-out {c['heldout_mean']:.4f} vs "
              f"zero-shot {c['zero_shot_mean']:.4f} (delta {c['delta']:+.4f}, n={c['n']})")
    print(f"report -> {out_path}")


if __name__ == "__main__":
    main()
