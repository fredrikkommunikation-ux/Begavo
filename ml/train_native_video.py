"""Train BEGAVO's experimental latent-video denoiser on approved tensor shards.

This trains model weights only. It does not encode videos, generate RGB frames,
or export MP4. The manifest must come from the rights/safety validation stage.
"""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path

import torch
from torch.utils.data import DataLoader, Dataset

from begavo_native_video_model import BegavoNativeVideoModel, diffusion_training_loss


class LatentShardDataset(Dataset):
    """Loads manifest rows whose .pt files contain latents [C,T,H,W] and embedding [D]."""

    def __init__(self, manifest: Path, split: str = "train"):
        self.manifest = manifest.resolve()
        root = self.manifest.parent
        self.items = []
        for line_no, line in enumerate(self.manifest.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            row = json.loads(line)
            if not isinstance(row, dict) or not isinstance(row.get("path"), str):
                raise ValueError(f"manifest line {line_no}: expected an object with a path")
            if row.get("split") != split:
                continue
            candidate = (root / row["path"]).resolve()
            try:
                candidate.relative_to(root)
            except ValueError as exc:
                raise ValueError(f"manifest line {line_no}: shard path escapes manifest directory") from exc
            if not candidate.is_file():
                raise ValueError(f"manifest line {line_no}: shard does not exist")
            self.items.append(candidate)
        if not self.items:
            raise ValueError(f"manifest has no rows for split={split!r}")

    def __len__(self):
        return len(self.items)

    def __getitem__(self, index):
        # weights_only prevents arbitrary pickle object loading on supported PyTorch versions.
        payload = torch.load(self.items[index], map_location="cpu", weights_only=True)
        if not isinstance(payload, dict) or "latents" not in payload or "prompt_embedding" not in payload:
            raise ValueError("each shard must contain latents and prompt_embedding tensors")
        latents = payload["latents"].float()
        embedding = payload["prompt_embedding"].float()
        if latents.ndim != 4 or embedding.ndim != 1:
            raise ValueError("shard row must contain [C,T,H,W] latents and [D] embedding")
        if not torch.isfinite(latents).all() or not torch.isfinite(embedding).all():
            raise ValueError("training shard contains NaN or infinite values")
        return latents, embedding


def collate(batch):
    latents, embeddings = zip(*batch)
    try:
        return torch.stack(latents), torch.stack(embeddings)
    except RuntimeError as exc:
        raise ValueError("batch items must have identical latent and embedding shapes") from exc


@torch.no_grad()
def evaluate(model, loader, device):
    model.eval()
    losses = []
    for latents, embeddings in loader:
        latents, embeddings = latents.to(device), embeddings.to(device)
        loss = diffusion_training_loss(model, latents, embeddings)
        if not torch.isfinite(loss):
            raise RuntimeError("validation produced a non-finite loss; checkpoint rejected")
        losses.append(float(loss.item()))
    model.train()
    return sum(losses) / len(losses)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("checkpoints"))
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--lr", type=float, default=1e-4)
    parser.add_argument("--seed", type=int, default=20261226)
    parser.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    args = parser.parse_args()
    if args.epochs < 1 or args.batch_size < 1 or args.lr <= 0:
        parser.error("epochs, batch size and learning rate must be positive")
    if args.device.startswith("cuda") and not torch.cuda.is_available():
        parser.error("CUDA was requested but is not available")

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    train_data = LatentShardDataset(args.manifest, "train")
    validation_data = LatentShardDataset(args.manifest, "validation")
    train_loader = DataLoader(train_data, batch_size=args.batch_size, shuffle=True, collate_fn=collate)
    validation_loader = DataLoader(validation_data, batch_size=args.batch_size, shuffle=False, collate_fn=collate)

    device = torch.device(args.device)
    model = BegavoNativeVideoModel().to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr)
    scaler = torch.amp.GradScaler("cuda", enabled=device.type == "cuda")

    args.output.mkdir(parents=True, exist_ok=True)
    step = 0
    model.train()
    for epoch in range(args.epochs):
        for latents, embeddings in train_loader:
            latents, embeddings = latents.to(device), embeddings.to(device)
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, enabled=device.type == "cuda"):
                loss = diffusion_training_loss(model, latents, embeddings)
            if not torch.isfinite(loss):
                raise RuntimeError("non-finite training loss; refusing to save a checkpoint")
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(optimizer)
            scaler.update()
            step += 1
            if step % 10 == 0:
                print(f"epoch={epoch + 1} step={step} loss={loss.item():.6f}")

        validation_loss = evaluate(model, validation_loader, device)
        checkpoint = {
            "model": model.state_dict(),
            "optimizer": optimizer.state_dict(),
            "epoch": epoch + 1,
            "step": step,
            "seed": args.seed,
            "validation_loss": validation_loss,
            "model_status": "experimental_unvalidated",
        }
        torch.save(checkpoint, args.output / f"begavo-video-{epoch + 1:04d}.pt")
        print(f"epoch={epoch + 1} validation_loss={validation_loss:.6f}")

    print(f"Training scaffold finished: {step} steps. Evaluate checkpoints before inference.")


if __name__ == "__main__":
    main()
