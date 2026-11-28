"""Generate conveyor telemetry and POST it to the local Apple Farm API."""
from __future__ import annotations

import argparse
import logging
import os
import random
import time
import uuid
from datetime import datetime, timezone

import requests

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
logger = logging.getLogger("mock_conveyor")
GRADES = ("Grade_1", "Grade_2", "Grade_3")


def make_event(min_weight: float, max_weight: float) -> dict:
    return {
        "event_id": str(uuid.uuid4()),
        "grade": random.choice(GRADES),
        "weight_kg": round(random.uniform(min_weight, max_weight), 3),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def send_event(api_url: str, token: str, event: dict) -> bool:
    headers = {"X-Conveyor-Token": token}
    for attempt in range(1, 4):
        try:
            response = requests.post(
                f"{api_url.rstrip('/')}/api/sorting-events",
                json=event,
                headers=headers,
                timeout=8,
            )
            response.raise_for_status()
            result = response.json()
            logger.info(
                "event=%s grade=%s weight=%.3fkg stock=%.3fkg duplicate=%s",
                result["event_id"],
                result["grade"],
                result["weight_kg"],
                result.get("current_stock_kg") or 0,
                result.get("duplicate", False),
            )
            return True
        except requests.HTTPError as exc:
            detail = exc.response.text[:500] if exc.response is not None else str(exc)
            logger.error("API rejected event (%s): %s", exc, detail)
            return False
        except requests.RequestException as exc:
            logger.warning("attempt %s/3 could not deliver event %s: %s", attempt, event["event_id"], exc)
            if attempt < 3:
                time.sleep(attempt)
    return False


def main() -> None:
    parser = argparse.ArgumentParser(description="Simulate apple conveyor classification events")
    parser.add_argument("--api-url", default=os.getenv("APPLE_API_URL", "http://127.0.0.1:8000"))
    parser.add_argument("--interval", type=float, default=3.0, help="Seconds between events")
    parser.add_argument("--min-kg", type=float, default=0.2)
    parser.add_argument("--max-kg", type=float, default=2.0)
    parser.add_argument("--once", action="store_true", help="Send one event and exit")
    args = parser.parse_args()

    token = os.getenv("APPLE_CONVEYOR_TOKEN", "")
    if not token:
        parser.error("APPLE_CONVEYOR_TOKEN is not configured. Start with run_all.bat or set the token.")
    if args.interval <= 0 or args.min_kg <= 0 or args.max_kg < args.min_kg:
        parser.error("Require interval > 0, min-kg > 0, and max-kg >= min-kg.")

    logger.info("Sending simulated events to %s every %.1fs; press Ctrl+C to stop", args.api_url, args.interval)
    try:
        while True:
            event = make_event(args.min_kg, args.max_kg)
            send_event(args.api_url, token, event)
            if args.once:
                return
            time.sleep(args.interval)
    except KeyboardInterrupt:
        logger.info("Conveyor simulator stopped")


if __name__ == "__main__":
    main()
