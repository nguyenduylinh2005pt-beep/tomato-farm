from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort


@dataclass(frozen=True)
class Prediction:
    predicted_class: str
    confidence: float
    probabilities: dict[str, float]

    def to_dict(self) -> dict:
        return asdict(self)


class TomatoPredictor:
    def __init__(self, model_path: Path | str) -> None:
        self.model_path = Path(model_path)
        metadata_path = self.model_path.with_suffix(".json")
        if not self.model_path.is_file():
            raise FileNotFoundError(f"Khong tim thay model ONNX: {self.model_path}")
        if not metadata_path.is_file():
            raise FileNotFoundError(f"Khong tim thay metadata: {metadata_path}")

        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        self.classes = list(metadata["classes"])
        self.image_size = int(metadata["image_size"])
        self.resize_size = int(metadata.get("resize_size", 256))
        self.mean = np.asarray(metadata["mean"], dtype=np.float32).reshape(1, 1, 3)
        self.std = np.asarray(metadata["std"], dtype=np.float32).reshape(1, 1, 3)

        available = ort.get_available_providers()
        preferred = [name for name in ("CUDAExecutionProvider", "CPUExecutionProvider") if name in available]
        self.session = ort.InferenceSession(str(self.model_path), providers=preferred)
        self.input_name = self.session.get_inputs()[0].name
        self.output_name = self.session.get_outputs()[0].name

    def preprocess(self, bgr_image: np.ndarray) -> np.ndarray:
        if bgr_image is None or bgr_image.size == 0:
            raise ValueError("Anh dau vao rong")
        if bgr_image.ndim != 3 or bgr_image.shape[2] != 3:
            raise ValueError(f"Anh phai co dang HxWx3, nhan duoc {bgr_image.shape}")

        rgb = cv2.cvtColor(bgr_image, cv2.COLOR_BGR2RGB)
        height, width = rgb.shape[:2]
        scale = self.resize_size / min(height, width)
        resized_width = max(self.image_size, round(width * scale))
        resized_height = max(self.image_size, round(height * scale))
        rgb = cv2.resize(rgb, (resized_width, resized_height), interpolation=cv2.INTER_LINEAR)
        left = (resized_width - self.image_size) // 2
        top = (resized_height - self.image_size) // 2
        rgb = rgb[top : top + self.image_size, left : left + self.image_size]

        tensor = rgb.astype(np.float32) / 255.0
        tensor = (tensor - self.mean) / self.std
        return np.transpose(tensor, (2, 0, 1))[None, ...].astype(np.float32)

    def predict(self, bgr_image: np.ndarray) -> Prediction:
        tensor = self.preprocess(bgr_image)
        logits = self.session.run([self.output_name], {self.input_name: tensor})[0][0]
        shifted = logits - np.max(logits)
        probabilities = np.exp(shifted) / np.exp(shifted).sum()
        index = int(np.argmax(probabilities))
        return Prediction(
            predicted_class=self.classes[index],
            confidence=float(probabilities[index]),
            probabilities={name: float(probabilities[i]) for i, name in enumerate(self.classes)},
        )

