from __future__ import annotations

import argparse
import json
import random
import time
from collections import Counter
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from torch import nn
from torch.utils.data import DataLoader
from torchvision import transforms
from torchvision.models import MobileNet_V3_Small_Weights, mobilenet_v3_small

from tomato_ai import CLASSES
from tomato_ai.dataset import TomatoDataset

MEAN = (0.485, 0.456, 0.406)
STD = (0.229, 0.224, 0.225)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train MobileNetV3-Small cho 3 muc do chin.")
    parser.add_argument("--data", type=Path, default=Path("../Dataset"))
    parser.add_argument("--output", type=Path, default=Path("artifacts"))
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--freeze-epochs", type=int, default=3)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--image-size", type=int, default=224)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--workers", type=int, default=2)
    return parser.parse_args()


def seed_everything(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def make_loaders(args: argparse.Namespace):
    train_transform = transforms.Compose(
        [
            transforms.RandomResizedCrop(args.image_size, scale=(0.75, 1.0)),
            transforms.RandomHorizontalFlip(),
            transforms.ColorJitter(brightness=0.15, contrast=0.15, saturation=0.10, hue=0.02),
            transforms.ToTensor(),
            transforms.Normalize(MEAN, STD),
        ]
    )
    eval_transform = transforms.Compose(
        [
            transforms.Resize(256),
            transforms.CenterCrop(args.image_size),
            transforms.ToTensor(),
            transforms.Normalize(MEAN, STD),
        ]
    )
    datasets = {
        "train": TomatoDataset(args.data / "train", train_transform),
        "valid": TomatoDataset(args.data / "valid", eval_transform),
        "test": TomatoDataset(args.data / "test", eval_transform),
    }
    loaders = {
        name: DataLoader(
            dataset,
            batch_size=args.batch_size,
            shuffle=name == "train",
            num_workers=args.workers,
            pin_memory=torch.cuda.is_available(),
        )
        for name, dataset in datasets.items()
    }
    return datasets, loaders


def evaluate(model: nn.Module, loader: DataLoader, device: torch.device):
    model.eval()
    true_labels: list[int] = []
    predictions: list[int] = []
    total_loss = 0.0
    criterion = nn.CrossEntropyLoss()
    with torch.inference_mode():
        for images, labels in loader:
            images, labels = images.to(device), labels.to(device)
            logits = model(images)
            total_loss += criterion(logits, labels).item() * labels.size(0)
            predictions.extend(logits.argmax(dim=1).cpu().tolist())
            true_labels.extend(labels.cpu().tolist())
    loss = total_loss / max(1, len(true_labels))
    macro_f1 = f1_score(true_labels, predictions, average="macro", zero_division=0)
    return loss, macro_f1, true_labels, predictions


def main() -> int:
    args = parse_args()
    if args.freeze_epochs < 0 or args.freeze_epochs > args.epochs:
        raise ValueError("freeze-epochs phai nam trong [0, epochs]")
    seed_everything(args.seed)
    args.output.mkdir(parents=True, exist_ok=True)
    datasets, loaders = make_loaders(args)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    print(f"Device: {device}")
    for split, dataset in datasets.items():
        print(f"{split}: {dict(dataset.counts)}; ignored={len(dataset.ignored)}")

    model = mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.DEFAULT)
    model.classifier[3] = nn.Linear(model.classifier[3].in_features, len(CLASSES))
    model.to(device)

    train_counts = Counter(label for _, label in datasets["train"].samples)
    weights = torch.tensor(
        [len(datasets["train"]) / (len(CLASSES) * train_counts[index]) for index in range(len(CLASSES))],
        dtype=torch.float32,
        device=device,
    )
    criterion = nn.CrossEntropyLoss(weight=weights)
    for parameter in model.features.parameters():
        parameter.requires_grad = args.freeze_epochs == 0
    optimizer = torch.optim.AdamW(
        (parameter for parameter in model.parameters() if parameter.requires_grad),
        lr=args.learning_rate,
        weight_decay=1e-4,
    )

    best_f1 = -1.0
    best_path = args.output / "tomato_mobilenetv3_small.pt"
    history: list[dict[str, float | int]] = []
    started = time.time()
    for epoch in range(args.epochs):
        if epoch == args.freeze_epochs and args.freeze_epochs > 0:
            for parameter in model.features.parameters():
                parameter.requires_grad = True
            optimizer = torch.optim.AdamW(model.parameters(), lr=args.learning_rate / 10, weight_decay=1e-4)

        model.train()
        running_loss = 0.0
        for images, labels in loaders["train"]:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad(set_to_none=True)
            logits = model(images)
            loss = criterion(logits, labels)
            loss.backward()
            optimizer.step()
            running_loss += loss.item() * labels.size(0)

        train_loss = running_loss / len(datasets["train"])
        valid_loss, valid_f1, _, _ = evaluate(model, loaders["valid"], device)
        row = {"epoch": epoch + 1, "train_loss": train_loss, "valid_loss": valid_loss, "valid_macro_f1": valid_f1}
        history.append(row)
        print(
            f"Epoch {epoch + 1:02d}/{args.epochs}: train_loss={train_loss:.4f} "
            f"valid_loss={valid_loss:.4f} macro_f1={valid_f1:.4f}"
        )
        if valid_f1 > best_f1:
            best_f1 = valid_f1
            torch.save({"state_dict": model.state_dict(), "classes": list(CLASSES), "image_size": args.image_size}, best_path)

    checkpoint = torch.load(best_path, map_location=device, weights_only=True)
    model.load_state_dict(checkpoint["state_dict"])
    test_loss, test_f1, true_labels, predictions = evaluate(model, loaders["test"], device)
    report = classification_report(
        true_labels,
        predictions,
        labels=list(range(len(CLASSES))),
        target_names=CLASSES,
        zero_division=0,
        output_dict=True,
    )
    metrics = {
        "model": "mobilenet_v3_small",
        "classes": list(CLASSES),
        "image_size": args.image_size,
        "best_valid_macro_f1": best_f1,
        "test_loss": test_loss,
        "test_macro_f1": test_f1,
        "confusion_matrix": confusion_matrix(true_labels, predictions, labels=list(range(len(CLASSES)))).tolist(),
        "classification_report": report,
        "history": history,
        "duration_seconds": time.time() - started,
        "seed": args.seed,
    }
    (args.output / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved: {best_path}")
    print(f"Test macro-F1: {test_f1:.4f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

