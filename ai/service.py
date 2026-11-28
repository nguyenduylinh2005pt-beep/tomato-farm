from __future__ import annotations

import argparse
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import numpy as np
import uvicorn
from fastapi import FastAPI, File, HTTPException, Query, UploadFile

from tomato_ai.predictor import Prediction, TomatoPredictor
from tomato_ai.serial_gateway import SerialGateway

MAX_UPLOAD_BYTES = 10 * 1024 * 1024


class Runtime:
    def __init__(self, model: Path, threshold: float, serial_port: str | None, camera_index: int) -> None:
        self.predictor = TomatoPredictor(model)
        self.threshold = threshold
        self.gateway = SerialGateway(serial_port) if serial_port else None
        self.camera_index = camera_index

    def close(self) -> None:
        if self.gateway:
            self.gateway.close()

    def response(self, prediction: Prediction, dispatch: bool) -> dict:
        accepted = prediction.confidence >= self.threshold
        result = {
            **prediction.to_dict(),
            "decision": prediction.predicted_class if accepted else "uncertain",
            "threshold": self.threshold,
            "dispatched": False,
        }
        if dispatch:
            if not accepted:
                result["dispatch_reason"] = "confidence_below_threshold"
            elif self.gateway is None:
                result["dispatch_reason"] = "serial_disabled"
            else:
                serial_result = self.gateway.dispatch(prediction.predicted_class, prediction.confidence)
                result["dispatched"] = serial_result.acknowledged
                result["serial"] = {
                    "message_id": serial_result.message_id,
                    "acknowledged": serial_result.acknowledged,
                    "response": serial_result.response,
                }
        return result


def create_app(model: Path, threshold: float = 0.70, serial_port: str | None = None, camera_index: int = 0) -> FastAPI:
    runtime: Runtime | None = None

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        nonlocal runtime
        runtime = Runtime(model, threshold, serial_port, camera_index)
        yield
        runtime.close()

    app = FastAPI(title="Tomato Ripeness AI Service", version="1.0.0", lifespan=lifespan)

    def get_runtime() -> Runtime:
        if runtime is None:
            raise HTTPException(status_code=503, detail="Service is starting")
        return runtime

    @app.get("/health")
    def health() -> dict:
        current = get_runtime()
        return {
            "status": "ok",
            "model": str(current.predictor.model_path),
            "classes": current.predictor.classes,
            "serial_enabled": current.gateway is not None,
        }

    @app.post("/predict")
    async def predict_image(
        file: UploadFile = File(...),
        dispatch: bool = Query(False, description="Gui ket qua dat nguong sang ESP32"),
    ) -> dict:
        content = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Image is larger than 10 MB")
        image = cv2.imdecode(np.frombuffer(content, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise HTTPException(status_code=400, detail="Invalid image")
        return get_runtime().response(get_runtime().predictor.predict(image), dispatch)

    @app.post("/camera/capture")
    def capture_camera(dispatch: bool = Query(False)) -> dict:
        current = get_runtime()
        camera = cv2.VideoCapture(current.camera_index, cv2.CAP_DSHOW)
        try:
            if not camera.isOpened():
                raise HTTPException(status_code=503, detail=f"Cannot open camera {current.camera_index}")
            ok, frame = False, None
            for _ in range(5):
                ok, frame = camera.read()
            if not ok:
                raise HTTPException(status_code=503, detail="Cannot read camera frame")
            return current.response(current.predictor.predict(frame), dispatch)
        finally:
            camera.release()

    return app


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Chay HTTP AI service tren PC.")
    parser.add_argument("--model", type=Path, default=Path("artifacts/tomato_mobilenetv3_small.onnx"))
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--threshold", type=float, default=0.70)
    parser.add_argument("--serial-port", help="Vi du COM3; bo trong de khong gui ESP32")
    parser.add_argument("--camera", type=int, default=0)
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    if not 0.0 < args.threshold <= 1.0:
        raise ValueError("threshold phai nam trong (0, 1]")
    uvicorn.run(
        create_app(args.model, args.threshold, args.serial_port, args.camera),
        host=args.host,
        port=args.port,
    )
