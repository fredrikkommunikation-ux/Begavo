# BEGAVO Native Video Model (research scaffold)

This folder starts BEGAVO's own model work. It is an original, untrained
conditional latent-video denoiser, not a finished video generator.

## Current boundary
- No pretrained weights, tokenizer, text encoder, VAE, dataset, or inference runtime is included.
- The model expects latent video tensors shaped `[batch, channels, frames, height, width]`
  and prompt embeddings supplied by a separately evaluated text-conditioning component.
- It cannot create pixels or MP4 files by itself.
- Do not expose generation as available until a trained checkpoint passes quality,
  performance, provenance, and safety evaluation.

## Training-data rules
- Use only videos BEGAVO owns or has documented permission to use.
- Keep source, license/consent, creator, and allowed-use metadata for every sample.
- Exclude sexual content and any content that cannot be safely classified.
- Never train on scraped or unlicensed media.

## Next engineering gates
1. Add a licensed-data manifest and deterministic preprocessing pipeline.
2. Build and evaluate a compact video-latent encoder/decoder.
3. Train small experiments only on explicitly available free compute; stop rather
   than silently switching to paid compute.
4. Measure VRAM, throughput, temporal consistency, and reproducibility.
5. Connect a checkpoint to the native scene runner only after frame-level safety
   inspection is available and fails closed.
6. Run unit tests and a tiny overfit experiment before any deployment claim.

Cloudflare Workers AI remains the planning/runtime control plane only unless a
verified supported inference path is explicitly configured. This scaffold does
not assume custom PyTorch execution inside a Worker.
