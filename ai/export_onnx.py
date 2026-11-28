from __future__ import annotations

import argparse
import json
from pathlib import Path

import torch
from torch import nn
from torchvision.models import mobilenet_v3_small

from tomato_ai import CLASSES

MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export checkpoint PyTorch sang ONNX.")
    parser.add_argument("--checkpoint", type=Path, default=Path("artifacts/tomato_mobilenetv3_small.pt"))
    parser.add_argument("--output", type=Path, default=Path("artifacts/tomato_mobilenetv3_small.onnx"))
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    checkpoint = torch.load(args.checkpoint, map_location="cpu", weights_only=True)
    classes = checkpoint.get("classes", list(CLASSES))
    if classes != list(CLASSES):
        raise ValueError(f"Sai thu tu class trong checkpoint: {classes}")
    image_size = int(checkpoint.get("image_size", 224))

    model = mobilenet_v3_small(weights=None)
    model.classifier[3] = nn.Linear(model.classifier[3].in_features, len(CLASSES))
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    args.output.parent.mkdir(parents=True, exist_ok=True)
    example = torch.zeros(1, 3, image_size, image_size, dtype=torch.float32)
    torch.onnx.export(
        model,
        example,
        args.output,
        input_names=["images"],
        output_names=["logits"],
        dynamic_axes={"images": {0: "batch"}, "logits": {0: "batch"}},
        opset_version=17,
        dynamo=False,
    )
    metadata = {
        "model": "mobilenet_v3_small",
        "classes": list(CLASSES),
        "image_size": image_size,
        "resize_size": 256,
        "mean": MEAN,
        "std": STD,
        "color_space": "RGB",
    }
    args.output.with_suffix(".json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"Saved: {args.output}")
    print(f"Saved: {args.output.with_suffix('.json')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

