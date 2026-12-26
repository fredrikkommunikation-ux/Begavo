#!/usr/bin/env bash
set -Eeuo pipefail

# BEGAVO self-hosted Wan2.1 server bootstrap.
# Run only on a BEGAVO-controlled Ubuntu host with NVIDIA drivers and a compatible GPU.
# This script does not rent compute, configure billing, open a public port, or deploy production.

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
ROOT="${BEGAVO_ROOT:-$REPO_ROOT}"
WAN_REPO="${WAN_REPO_DIR:-/srv/Wan2.1}"
MODEL_DIR="${WAN_MODEL_DIR:-/srv/models/Wan2.1-T2V-1.3B}"
SERVICE_USER="${BEGAVO_SERVICE_USER:-${SUDO_USER:-$USER}}"
ENV_FILE="/etc/begavo-video-engine.env"
SERVICE_FILE="/etc/systemd/system/begavo-video-engine.service"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Kör med sudo: sudo bash local-engine/install-server.sh"
  exit 1
fi

if ! command -v nvidia-smi >/dev/null 2>&1; then
  echo "STOPP: NVIDIA-drivrutin/nvidia-smi saknas. Ingen installation fortsätter."
  exit 1
fi
if ! command -v git >/dev/null 2>&1 || ! command -v ffmpeg >/dev/null 2>&1; then
  echo "STOPP: Installera git och FFmpeg först. Scriptet installerar inte systempaket automatiskt."
  exit 1
fi
if ! id "$SERVICE_USER" >/dev/null 2>&1; then
  echo "STOPP: Tjänstekontot $SERVICE_USER finns inte."
  exit 1
fi

GPU_INFO="$(nvidia-smi --query-gpu=name,memory.total --format=csv,noheader | head -n1)"
echo "Hittad GPU: $GPU_INFO"
mkdir -p "$ROOT" "$(dirname "$MODEL_DIR")"
chown -R "$SERVICE_USER":"$(id -gn "$SERVICE_USER")" "$ROOT" "$(dirname "$MODEL_DIR")"

if [[ ! -d "$WAN_REPO/.git" ]]; then
  sudo -u "$SERVICE_USER" git clone --depth 1 https://github.com/Wan-Video/Wan2.1.git "$WAN_REPO"
fi
if [[ ! -f "$WAN_REPO/generate.py" ]]; then
  echo "STOPP: Wan2.1 generate.py saknas i $WAN_REPO"
  exit 1
fi

python_bin="$(command -v python3.11 || command -v python3)"
if [[ -z "$python_bin" ]]; then echo "STOPP: Python 3.10/3.11 krävs."; exit 1; fi
sudo -u "$SERVICE_USER" "$python_bin" -c 'import sys; assert sys.version_info >= (3,10) and sys.version_info < (3,12), sys.version'
sudo -u "$SERVICE_USER" "$python_bin" -m venv "$ROOT/venv"
VENV="$ROOT/venv/bin"
sudo -u "$SERVICE_USER" "$VENV/pip" install --upgrade pip
sudo -u "$SERVICE_USER" "$VENV/pip" install modelscope
sudo -u "$SERVICE_USER" "$VENV/pip" install -r "$WAN_REPO/requirements.txt"
sudo -u "$SERVICE_USER" "$VENV/pip" install -r "$REPO_ROOT/local-engine/requirements-safety.txt"

# Never silently substitute CPU or paid inference. Require CUDA before downloading the large weights.
sudo -u "$SERVICE_USER" "$VENV/python" - <<'PY'
import torch
if not torch.cuda.is_available():
    raise SystemExit("STOPP: PyTorch hittar ingen CUDA-GPU. Kontrollera drivrutin och installera rätt PyTorch CUDA-build.")
p = torch.cuda.get_device_properties(0)
vram = p.total_memory / (1024**3)
print(f"CUDA redo: {p.name}, {vram:.2f} GiB VRAM")
if vram < 8.19:
    raise SystemExit("STOPP: GPU:n har mindre än cirka 8,2 GiB VRAM.")
PY

sudo -u "$SERVICE_USER" "$VENV/modelscope" download --model Wan-AI/Wan2.1-T2V-1.3B --local_dir "$MODEL_DIR"
chown -R "$SERVICE_USER":"$(id -gn "$SERVICE_USER")" "$WAN_REPO" "$MODEL_DIR"

if [[ ! -f "$ENV_FILE" ]]; then
  TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  cat > "$ENV_FILE" <<EOF
WAN_REPO_DIR=$WAN_REPO
WAN_MODEL_DIR=$MODEL_DIR
BEGAVO_ENABLE_LOCAL_VIDEO=true
BEGAVO_BIND_HOST=0.0.0.0
BEGAVO_PORT=8765
BEGAVO_SERVER_TOKEN=$TOKEN
EOF
  chmod 600 "$ENV_FILE"
  chown root:root "$ENV_FILE"
  echo
  echo "BEGAVO_SERVER_TOKEN skapades och sparades i $ENV_FILE (root-only)."
  echo "Kopiera hemligheten säkert till Cloudflare Worker secret NEURAL_VIDEO_SERVER_TOKEN."
else
  echo "Befintlig $ENV_FILE bevarades; ingen token roterades."
fi

cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=BEGAVO self-hosted Wan2.1 video engine
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$SERVICE_USER
Group=$(id -gn "$SERVICE_USER")
WorkingDirectory=$ROOT
Environment=HOME=$ROOT
EnvironmentFile=$ENV_FILE
ExecStart=$VENV/python $REPO_ROOT/local-engine/server.py
Restart=on-failure
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$ROOT
ReadWritePaths=$REPO_ROOT/local-engine/outputs
ReadWritePaths=$MODEL_DIR
ReadWritePaths=$WAN_REPO
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

mkdir -p "$REPO_ROOT/local-engine/outputs"
chown -R "$SERVICE_USER":"$(id -gn "$SERVICE_USER")" "$REPO_ROOT/local-engine"
chmod 700 "$REPO_ROOT/local-engine/outputs"

systemctl daemon-reload
systemctl enable --now begavo-video-engine
echo
echo "BEGAVO-motorn installerades. Kontrollera: systemctl status begavo-video-engine"
echo "VIKTIGT: Konfigurera Cloudflare Tunnel till http://127.0.0.1:8765."
echo "Blockera publik inkommande trafik till port 8765. Öppna inte porten mot internet."
echo "Worker secrets krävs innan mobilen kan nå motorn: NEURAL_VIDEO_SERVER_URL och NEURAL_VIDEO_SERVER_TOKEN."
