"""CPU unit tests for BEGAVO's experimental native video training scaffold."""
import json
import tempfile
import unittest
from pathlib import Path

import torch

from begavo_native_video_model import BegavoNativeVideoModel, diffusion_training_loss
from train_native_video import LatentShardDataset, collate


class NativeVideoTrainingTests(unittest.TestCase):
    def test_model_preserves_latent_shape(self):
        model = BegavoNativeVideoModel(latent_channels=4, width=8, condition_width=16, blocks=1)
        x = torch.randn(2, 4, 3, 8, 8)
        prompt = torch.randn(2, 16)
        timestep = torch.rand(2)
        self.assertEqual(tuple(model(x, timestep, prompt).shape), tuple(x.shape))

    def test_training_loss_is_finite_and_differentiable(self):
        model = BegavoNativeVideoModel(latent_channels=4, width=8, condition_width=16, blocks=1)
        x = torch.randn(2, 4, 3, 8, 8)
        prompt = torch.randn(2, 16)
        loss = diffusion_training_loss(model, x, prompt, noise=torch.zeros_like(x))
        self.assertTrue(torch.isfinite(loss).item())
        loss.backward()
        self.assertIsNotNone(model.output.weight.grad)

    def test_dataset_filters_split_and_rejects_path_escape(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            torch.save({"latents": torch.zeros(4, 2, 4, 4), "prompt_embedding": torch.zeros(16)}, root / "train.pt")
            torch.save({"latents": torch.ones(4, 2, 4, 4), "prompt_embedding": torch.ones(16)}, root / "val.pt")
            manifest = root / "manifest.jsonl"
            rows = [
                {"path": "train.pt", "split": "train"},
                {"path": "val.pt", "split": "validation"},
            ]
            manifest.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")
            train = LatentShardDataset(manifest, "train")
            validation = LatentShardDataset(manifest, "validation")
            self.assertEqual(len(train), 1)
            self.assertEqual(len(validation), 1)
            self.assertEqual(float(validation[0][0].mean()), 1.0)

            manifest.write_text(json.dumps({"path": "../outside.pt", "split": "train"}), encoding="utf-8")
            with self.assertRaises(ValueError):
                LatentShardDataset(manifest, "train")

    def test_collate_rejects_mismatched_shapes(self):
        with self.assertRaises(ValueError):
            collate([
                (torch.zeros(4, 2, 4, 4), torch.zeros(16)),
                (torch.zeros(4, 3, 4, 4), torch.zeros(16)),
            ])


if __name__ == "__main__":
    unittest.main()
