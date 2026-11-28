from __future__ import annotations

import json
import threading
from dataclasses import dataclass

try:
    import serial
except ImportError:  # Allows AI-only use before the optional serial dependency is installed.
    serial = None


@dataclass(frozen=True)
class DispatchResult:
    message_id: int
    acknowledged: bool
    response: dict | None


class SerialGateway:
    """Line-delimited JSON link from the PC to the ESP32."""

    def __init__(self, port: str, baudrate: int = 115200, timeout: float = 2.0) -> None:
        if serial is None:
            raise RuntimeError("Thieu pyserial. Cai bang: pip install pyserial")
        self._serial = serial.Serial(port=port, baudrate=baudrate, timeout=timeout, write_timeout=timeout)
        self._lock = threading.Lock()
        self._next_id = 1

    def close(self) -> None:
        if self._serial.is_open:
            self._serial.close()

    def dispatch(self, predicted_class: str, confidence: float) -> DispatchResult:
        with self._lock:
            message_id = self._next_id
            self._next_id += 1
            message = {
                "id": message_id,
                "class": predicted_class,
                "confidence": round(confidence, 6),
            }
            self._serial.reset_input_buffer()
            self._serial.write((json.dumps(message, separators=(",", ":")) + "\n").encode("utf-8"))
            self._serial.flush()
            raw_response = self._serial.readline()
            if not raw_response:
                return DispatchResult(message_id, False, None)
            try:
                response = json.loads(raw_response.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                return DispatchResult(message_id, False, {"raw": raw_response.decode("utf-8", errors="replace").strip()})
            acknowledged = response.get("id") == message_id and response.get("status") == "accepted"
            return DispatchResult(message_id, acknowledged, response)
