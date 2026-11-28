from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from typing import Callable

from PIL import Image
from torch.utils.data import Dataset

from . import CLASSES

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
CLASS_ALIASES = {
    "unripe": "unripe",
    "semi_ripe": "semi_ripe",
    "semiripe": "semi_ripe",
    "semi-ripe": "semi_ripe",
    "ripe": "fully_ripe",
    "fully_ripe": "fully_ripe",
    "fullyripe": "fully_ripe",
    "fully-ripe": "fully_ripe",
}


def canonical_class(folder_name: str) -> str | None:
    return CLASS_ALIASES.get(folder_name.strip().lower().replace(" ", "_"))


def source_id(path: Path) -> str:
    """Remove Roboflow's augmentation hash to recover the source-image id."""
    return re.split(r"_jpg\.rf\.", path.stem, maxsplit=1)[0]


def scan_split(split_dir: Path) -> tuple[list[tuple[Path, int]], Counter[str], list[Path]]:
    if not split_dir.is_dir():
        raise FileNotFoundError(f"Khong tim thay tap du lieu: {split_dir}")

    samples: list[tuple[Path, int]] = []
    ignored: list[Path] = []
    counts: Counter[str] = Counter()
    class_to_index = {name: index for index, name in enumerate(CLASSES)}

    for class_dir in sorted(path for path in split_dir.iterdir() if path.is_dir()):
        label = canonical_class(class_dir.name)
        images = sorted(
            path for path in class_dir.rglob("*") if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS
        )
        if label is None:
            ignored.extend(images)
            continue
        counts[label] += len(images)
        samples.extend((path, class_to_index[label]) for path in images)

    return samples, counts, ignored


class TomatoDataset(Dataset):
    def __init__(self, split_dir: Path, transform: Callable | None = None) -> None:
        self.samples, self.counts, self.ignored = scan_split(split_dir)
        self.transform = transform
        missing = [name for name in CLASSES if self.counts[name] == 0]
        if missing:
            raise ValueError(
                f"{split_dir}: thieu lop {', '.join(missing)}. "
                "Can du ca 3 lop truoc khi train model chinh thuc."
            )

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, index: int):
        path, label = self.samples[index]
        with Image.open(path) as image:
            image = image.convert("RGB")
        if self.transform:
            image = self.transform(image)
        return image, label

