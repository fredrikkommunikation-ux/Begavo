"""GPU-free, deterministic still-image motion renderer for BEGAVO.

This is an editing fallback, not generative AI: it animates one local still image
with FFmpeg. It never downloads inputs, executes a shell, or publishes before
the injected full-frame safety scanner approves the finished MP4.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import uuid
from pathlib import Path
from typing import Callable

WIDTH, HEIGHT, FPS = 1280, 720, 24
MIN_SECONDS, MAX_SECONDS = 2, 12
MOTION = {
    "zoom_in": "min(zoom+0.0012,1.08)",
    "zoom_out": "if(eq(on,1),1.08,max(zoom-0.0012,1.0))",
    "pan_left": "1.04",
    "pan_right": "1.04",
}


class CpuMotionError(RuntimeError):
    """Raised when a local CPU-friendly render cannot be safely completed."""


def render_still_motion(
    image_path: str | Path,
    output_dir: str | Path,
    *,
    duration_seconds: int = 5,
    motion: str = "zoom_in",
    ffmpeg_path: str = "ffmpeg",
    runner: Callable = subprocess.run,
    scanner: Callable[[Path, str], tuple[bool, str]],
) -> dict:
    """Create and scan a short 720p MP4 from one operator-selected local image."""
    source = Path(image_path).expanduser()
    if source.is_symlink() or not source.is_file():
        raise CpuMotionError("Input must be an existing regular local image.")
    source = source.resolve()
    if source.stat().st_size <= 0 or source.stat().st_size > 30 * 1024 * 1024:
        raise CpuMotionError("Image must be between 1 byte and 30 MiB.")
    if isinstance(duration_seconds, bool) or not isinstance(duration_seconds, int) or not MIN_SECONDS <= duration_seconds <= MAX_SECONDS:
        raise CpuMotionError("Duration must be between 2 and 12 whole seconds.")
    if motion not in MOTION:
        raise CpuMotionError("Motion preset is not allowlisted.")
    executable = shutil.which(ffmpeg_path) or (str(Path(ffmpeg_path).resolve()) if Path(ffmpeg_path).is_file() else None)
    if not executable:
        raise CpuMotionError("FFmpeg is unavailable; no render was started.")

    destination = Path(output_dir).expanduser()
    if destination.is_symlink():
        raise CpuMotionError("Output directory cannot be a symbolic link.")
    destination.mkdir(parents=True, exist_ok=True)
    destination = destination.resolve()
    final_path = destination / (uuid.uuid4().hex + ".mp4")
    temporary_path = destination / (uuid.uuid4().hex + ".partial.mp4")
    frames = duration_seconds * FPS
    zoom = MOTION[motion]
    if motion.startswith("pan_"):
        x_expr = "min(max(iw/2-(iw/zoom/2)+" + ("on*0.35" if motion == "pan_left" else "-on*0.35") + ",0),iw-iw/zoom)"
        y_expr = "ih/2-ih/zoom/2"
    else:
        x_expr, y_expr = "iw/2-iw/zoom/2", "ih/2-ih/zoom/2"
    video_filter = (
        "scale=1600:900:force_original_aspect_ratio=increase,"
        "crop=1600:900,"
        f"zoompan=z='{zoom}':x='{x_expr}':y='{y_expr}':d=1:s={WIDTH}x{HEIGHT}:fps={FPS},"
        "format=yuv420p"
    )
    command = [
        executable, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-loop", "1", "-i", str(source), "-vf", video_filter,
        "-frames:v", str(frames), "-an", "-c:v", "libx264",
        "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", str(temporary_path),
    ]
    try:
        completed = runner(
            command, capture_output=True, text=True,
            timeout=duration_seconds * 30 + 60, check=False, shell=False,
        )
        if completed.returncode != 0:
            raise CpuMotionError("FFmpeg CPU render failed.")
        if not temporary_path.is_file() or temporary_path.stat().st_size < 1024:
            raise CpuMotionError("FFmpeg did not produce a valid-sized MP4.")
        with temporary_path.open("rb") as handle:
            if b"ftyp" not in handle.read(64):
                raise CpuMotionError("Rendered output is not a valid MP4 container.")
        passed, detail = scanner(temporary_path, executable)
        if passed is not True:
            raise CpuMotionError("Full-frame safety scan failed; render was discarded.")
        os.replace(temporary_path, final_path)
        return {
            "status": "ready",
            "renderMode": "cpu_still_motion",
            "motion": motion,
            "durationSeconds": duration_seconds,
            "fps": FPS,
            "width": WIDTH,
            "height": HEIGHT,
            "outputPath": str(final_path),
            "bytes": final_path.stat().st_size,
            "safetyDetail": str(detail)[:200],
        }
    except CpuMotionError:
        temporary_path.unlink(missing_ok=True)
        final_path.unlink(missing_ok=True)
        raise
    except subprocess.TimeoutExpired:
        temporary_path.unlink(missing_ok=True)
        final_path.unlink(missing_ok=True)
        raise CpuMotionError("CPU render exceeded its time limit.") from None
    except Exception as exc:
        temporary_path.unlink(missing_ok=True)
        final_path.unlink(missing_ok=True)
        raise CpuMotionError("CPU render or safety scan failed: " + type(exc).__name__) from None
