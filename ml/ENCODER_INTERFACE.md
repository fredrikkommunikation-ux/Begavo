# BEGAVO native video encoder contract

This document defines the missing boundary between source media and the latent
training/inference model. It is intentionally a contract, not a fake encoder.

## Required stages

1. Decode licensed, consented source video into RGB frames with timestamps.
2. Run the complete source clip through BEGAVO's separate safety review. A
   manifest value of `moderation: passed` must only be written by that real
   review service, never by a user-provided flag or this encoder.
3. Normalize frame rate, dimensions, color space, and audio metadata.
4. Encode frames into a temporally consistent latent tensor
   `[C,T,H,W]` using a versioned video VAE. Record the exact encoder model,
   version, preprocessing settings, and checksum.
5. Encode the text prompt into a fixed-width embedding `[D]` using a
   versioned text encoder. Record the exact model/version and tokenizer.
6. Write a tensor shard containing only `latents` and `prompt_embedding`,
   plus a sidecar metadata record linking it to the validated source row.
7. Verify tensor dimensions, finite values, checksums, and source/encoder
   provenance before training.

## Hard requirements

- No unlicensed or scraped training media. Keep documented rights and consent.
- No pornographic or sexually explicit source material. Uncertain moderation
  means rejection. This document does not perform moderation.
- Never train on a clip merely because its manifest says passed unless the
  moderation pipeline actually reviewed the entire clip.
- Train/validation splits must be grouped by creator/session/source sequence.
- The VAE and text encoder must be compatible with the BEGAVO denoiser's
  latent channel count and embedding width.
- The first implementation must be reproducible and CPU-testable on tiny
  synthetic fixtures. Production encoding will need substantial compute.
- Do not silently substitute a third-party hosted video API or paid GPU.

## Current status

BEGAVO has a research denoiser architecture, a guarded dataset manifest
validator, a training loop, and unit tests. It does not yet have a video VAE,
text encoder, trained checkpoint, inference runner, RGB decoder, audio/video
muxer, or complete frame moderation service. Therefore it cannot generate
real AI video or export a generated MP4 yet.
