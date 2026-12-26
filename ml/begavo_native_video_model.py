"""BEGAVO's experimental native video model architecture.

This is an original, untrained research scaffold. It does not contain weights and
cannot generate usable video until trained and evaluated on licensed video data.
PyTorch is a development/training dependency; this module is not a Cloudflare Worker.
"""
from __future__ import annotations

try:
    import torch
    from torch import nn
    import torch.nn.functional as F
except ImportError as exc:  # Keep the limitation explicit for lightweight environments.
    raise RuntimeError(
        "BEGAVO model development requires PyTorch. Install the project ML "
        "requirements in a permitted training environment."
    ) from exc


class TimeEmbedding(nn.Module):
    def __init__(self, width: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(1, width), nn.SiLU(), nn.Linear(width, width)
        )

    def forward(self, t):
        return self.net(t.reshape(-1, 1).float())


class ResidualVideoBlock(nn.Module):
    def __init__(self, channels: int, condition_width: int):
        super().__init__()
        self.norm1 = nn.GroupNorm(8, channels)
        self.conv1 = nn.Conv3d(channels, channels, 3, padding=1)
        self.norm2 = nn.GroupNorm(8, channels)
        self.conv2 = nn.Conv3d(channels, channels, 3, padding=1)
        self.condition = nn.Linear(condition_width, channels * 2)

    def forward(self, x, condition):
        scale, shift = self.condition(condition).chunk(2, dim=-1)
        h = self.norm1(x)
        h = h * (1 + scale[:, :, None, None, None]) + shift[:, :, None, None, None]
        h = self.conv1(F.silu(h))
        h = self.conv2(F.silu(self.norm2(h)))
        return x + h * 0.1


class BegavoNativeVideoModel(nn.Module):
    """Small conditional latent-video denoiser; deliberately starts untrained."""

    def __init__(self, latent_channels: int = 4, width: int = 64,
                 condition_width: int = 256, blocks: int = 4):
        super().__init__()
        if width % 8:
            raise ValueError("width must be divisible by 8 for GroupNorm")
        self.time = TimeEmbedding(condition_width)
        self.prompt = nn.Sequential(
            nn.Linear(condition_width, condition_width), nn.SiLU(),
            nn.Linear(condition_width, condition_width)
        )
        self.input = nn.Conv3d(latent_channels, width, 3, padding=1)
        self.blocks = nn.ModuleList(
            ResidualVideoBlock(width, condition_width) for _ in range(blocks)
        )
        self.output_norm = nn.GroupNorm(8, width)
        self.output = nn.Conv3d(width, latent_channels, 3, padding=1)

    def forward(self, noisy_latents, timestep, prompt_embedding):
        if noisy_latents.ndim != 5:
            raise ValueError("expected [batch, channels, frames, height, width]")
        condition = self.time(timestep) + self.prompt(prompt_embedding)
        x = self.input(noisy_latents)
        for block in self.blocks:
            x = block(x, condition)
        return self.output(F.silu(self.output_norm(x)))


def diffusion_training_loss(model, clean_latents, prompt_embedding, noise=None):
    """Simple epsilon-prediction objective for licensed latent-video training data."""
    if clean_latents.ndim != 5:
        raise ValueError("clean_latents must be [B,C,T,H,W]")
    noise = torch.randn_like(clean_latents) if noise is None else noise
    timestep = torch.rand(clean_latents.shape[0], device=clean_latents.device)
    amount = timestep[:, None, None, None, None]
    noisy = clean_latents * (1 - amount) + noise * amount
    prediction = model(noisy, timestep, prompt_embedding)
    return F.mse_loss(prediction, noise)
