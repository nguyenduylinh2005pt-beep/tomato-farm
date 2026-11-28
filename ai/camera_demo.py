from __future__ import annotations

import argparse
from pathlib import Path

import cv2

from tomato_ai.predictor import TomatoPredictor
from tomato_ai.serial_gateway import SerialGateway


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Demo webcam: Space de phan loai, Q de thoat.")
    parser.add_argument("--model", type=Path, default=Path("artifacts/tomato_mobilenetv3_small.onnx"))
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--threshold", type=float, default=0.70)
    parser.add_argument("--serial-port", help="Vi du COM3; bo trong de chi demo AI")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    predictor = TomatoPredictor(args.model)
    gateway = SerialGateway(args.serial_port) if args.serial_port else None
    camera = cv2.VideoCapture(args.camera, cv2.CAP_DSHOW)
    if not camera.isOpened():
        raise RuntimeError(f"Khong mo duoc camera {args.camera}")

    message = "SPACE: classify | Q: quit"
    color = (255, 255, 255)
    try:
        while True:
            ok, frame = camera.read()
            if not ok:
                raise RuntimeError("Khong doc duoc frame tu webcam")
            cv2.putText(frame, message, (20, 35), cv2.FONT_HERSHEY_SIMPLEX, 0.75, color, 2, cv2.LINE_AA)
            cv2.imshow("Tomato Ripeness", frame)
            key = cv2.waitKey(1) & 0xFF
            if key in (ord("q"), 27):
                break
            if key == ord(" "):
                prediction = predictor.predict(frame)
                if prediction.confidence < args.threshold:
                    message = f"UNCERTAIN ({prediction.predicted_class}: {prediction.confidence:.1%})"
                    color = (0, 165, 255)
                else:
                    message = f"{prediction.predicted_class}: {prediction.confidence:.1%}"
                    color = (0, 255, 0)
                    if gateway:
                        sent = gateway.dispatch(prediction.predicted_class, prediction.confidence)
                        message += " | ESP32 ACK" if sent.acknowledged else " | ESP32 NO ACK"
                        color = (0, 255, 0) if sent.acknowledged else (0, 0, 255)
    finally:
        camera.release()
        cv2.destroyAllWindows()
        if gateway:
            gateway.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

