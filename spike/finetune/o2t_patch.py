"""Monkeypatch onnx2torch to support opset-18 Resize.

The verified fpn_resnet50_fp_512.onnx uses opset 18; onnx2torch 1.5.15 only
registers Resize converters for v10/v11/v13. Resize-18's only relevant delta
is the `antialias` attribute (default 0); this model's Resize nodes use
mode='nearest', nearest_mode='floor', which the v11/v13 converter already
handles exactly like torch's interpolate.
"""
from onnx2torch.node_converters import registry
from onnx2torch.node_converters.registry import OperationDescription

_V13 = OperationDescription(domain="", operation_type="Resize", version=13)
_V18 = OperationDescription(domain="", operation_type="Resize", version=18)

if _V18 not in registry._CONVERTER_REGISTRY:
    fn = registry._CONVERTER_REGISTRY[_V13]
    registry.add_converter(operation_type="Resize", version=18)(fn)
