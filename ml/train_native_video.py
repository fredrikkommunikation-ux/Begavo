"""Train BEGAVO's experimental latent-video denoiser on approved tensor shards.

This trains model weights only. It does not encode videos, generate RGB frames,
or export MP4. Prepare licensed and fully safety-reviewed latent tensors and
prompt embeddings with a separately reviewed encoder pipeline first.
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

import torch
from torch.utils.data import DataLoader, Dataset

from begavo_native_video_model import BegavoNativeVideoModel, diffusion_training_loss


class LatentShardDataset(Dataset):
    """Loads .pt shards containing latents [N,C,T,H,W] and embeds [N,D]."""

    def __init__(self, manifest: Path):
        self.items = [json.loads(line) for line in manifest.read_text().splitlines() if line.strip()]
        if not self.items:
            raise ValueError("manifest is empty")
        for item in self.items:
            if set(("path", "split")) - item.keys():
                raise ValueError("each row needs path and split")

    def __len__(self):
        return len(self.items)

    def __getitem__(self, index):
        item = self.items[index]
        payload = torch.load(item["path"], map_location="cpu", weights_only=True)
        latents = payload["latents"].float()
        embedding = payload["prompt_embedding"].float()
        if latents.ndim != 4 or embedding.ndim != 1:
            raise ValueError("shard row must contain [C,T,H,W] latents and [D] embedding")
        return latents, embedding


def collate(batch):
    latents, embeddings = zip(*batch)
    return torch.stack(latents), torch.stack(embeddings)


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

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    train_rows = [json.loads(line) for line in args.manifest.read_text().splitlines() if line.strip()]
    train_manifest = args.output / "train_manifest.jsonl"
    train_manifest.parent.mkdir(parents=True, exist_ok=True)
    selected = [row for row in train_rows if row.get("split") == "train"]
    if not selected:
        raise SystemExit("No approved training rows in manifest (split=train).")
    train_manifest.write_text("".join(json.dumps(row) + "\n" for row in selected))

    dataset = LatentShardDataset(train_manifest)
    loader = DataLoader(dataset, batch_size=args.batch_size, shuffle=True, collate_fn=collate)
    device = torch.device(args.device)
    model = BegavoNativeVideoModel().to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr)
    scaler = torch.amp.GradScaler("cuda", enabled=device.type == "cuda")

    args.output.mkdir(parents=True, exist_ok=True)
    step = 0
    model.train()
    for epoch in range(args.epochs):
        for latents, embeddings in loader:
            latents, embeddings = latents.to(device), embeddings.to(device)
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, enabled=device.type == "cuda"):
                loss = diffusion_training_loss(model, latents, embeddings)
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(optimizer)
            scaler.update()
            step += 1
            if step % 10 == 0:
                print(f"epoch={epoch + 1} step={step} loss={loss.item():.6f}")

        checkpoint = {
            "model": model.state_dict(),
            "optimizer": optimizer.state_dict(),
            "epoch": epoch + 1,
            "step": step,
            "seed": args.seed,
            "model_status": "experimental_unvalidated",
        }
        torch.save(checkpoint, args.output / f"begavo-video-{epoch + 1:04d}.pt")

    print(f"Training scaffold finished: {step} steps. Evaluate checkpoints before inference.")


if __name__ == "__main__":
    main()
