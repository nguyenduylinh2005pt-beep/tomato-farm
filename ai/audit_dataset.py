from __future__ import annotations

import argparse
from collections import defaultdict
from pathlib import Path

from tomato_ai import CLASSES
from tomato_ai.dataset import scan_split, source_id


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Kiem tra dataset phan loai do chin ca chua.")
    parser.add_argument("--data", type=Path, default=Path("../Dataset"))
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    split_names = ("train", "valid", "test")
    owners: dict[str, set[str]] = defaultdict(set)
    has_error = False

    print(f"Dataset: {args.data.resolve()}")
    for split in split_names:
        samples, counts, ignored = scan_split(args.data / split)
        summary = ", ".join(f"{name}={counts[name]}" for name in CLASSES)
        print(f"{split:>5}: {summary}; ignored={len(ignored)}")
        missing = [name for name in CLASSES if counts[name] == 0]
        if missing:
            has_error = True
            print(f"  ERROR: thieu lop: {', '.join(missing)}")
        for path, _ in samples:
            owners[source_id(path)].add(split)

    leaking = {key: value for key, value in owners.items() if len(value) > 1}
    if leaking:
        has_error = True
        print(f"ERROR: {len(leaking)} source image xuat hien o nhieu split:")
        for key, splits in sorted(leaking.items())[:20]:
            print(f"  {key}: {', '.join(sorted(splits))}")
    else:
        print("OK: khong phat hien source id bi ro ri giua cac split.")

    if has_error:
        print("Dataset CHUA SAN SANG cho model 3 lop.")
        return 1
    print("Dataset da qua kiem tra cau truc co ban.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

