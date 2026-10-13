"""Export a finetuned torch checkpoint back to ONNX for the spike eval driver.

Loads the onnx2torch-converted model architecture, loads finetuned weights,
exports to ONNX with the same input/output contract as the original
fpn_resnet50_fp_512.onnx, so spike/eval/easyportrait-run.py runs unchanged.
"""
import os
import sys
import torch

REPO = "/home/hatch/workspace/repos/smiledraft"
FINETUNE = os.path.join(REPO, "spike", "finetune")
sys.path.insert(0, FINETUNE)
from ft_train import get_model, IN_SIZE  # noqa: E402

CKPT_DIR = os.path.join(REPO, "eval", "models")


def main():
    ckpt = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        CKPT_DIR, "easyportrait_ft_final.pt")
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
        CKPT_DIR, "easyportrait-ft-512.onnx")
    print(f"loading architecture...", flush=True)
    model = get_model()
    print(f"loading weights {ckpt} ...", flush=True)
    state = torch.load(ckpt, map_location="cpu")
    # state may be full model or state_dict
    if isinstance(state, dict) and not any(isinstance(v, torch.Tensor) for v in state.values()):
        pass
    try:
        model.load_state_dict(state, strict=True)
        print("strict load ok", flush=True)
    except RuntimeError as e:
        print(f"strict load failed ({str(e)[:200]}), trying non-strict", flush=True)
        model.load_state_dict(state, strict=False)
    model.eval()
    dummy = torch.randn(1, 3, IN_SIZE, IN_SIZE)
    print(f"exporting to {out} ...", flush=True)
    torch.onnx.export(
        model, dummy, out,
        input_names=["image"], output_names=["output"],
        dynamic_axes={"image": {0: "batch"}, "output": {0: "batch"}},
        opset_version=14,
    )
    print("exported", flush=True)
    # sanity: run the exported ONNX via onnxruntime if available
    try:
        import onnxruntime as ort
        import numpy as np
        sess = ort.InferenceSession(out, providers=["CPUExecutionProvider"])
        x = np.random.rand(1, 3, IN_SIZE, IN_SIZE).astype(np.float32)
        y = sess.run(None, {"input": x})[0]
        print("onnxruntime check ok, output shape:", y.shape, flush=True)
    except ImportError:
        print("(onnxruntime not installed; skipping runtime check)", flush=True)


if __name__ == "__main__":
    main()
