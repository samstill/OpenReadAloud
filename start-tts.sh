#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="${TTS_BACKEND:-phonon}"

case "$BACKEND" in
  phonon)
    exec uv run --with "ptts>=0.8.5" --with "numpy>=1.26.0" "$SCRIPT_DIR/tts-server.py" --backend phonon "$@"
    ;;
  supertonic)
    exec uv run --with "supertonic>=1.3.1" --with "numpy>=1.26.0" "$SCRIPT_DIR/tts-server.py" --backend supertonic "$@"
    ;;
  kokoro)
    exec uv run --python 3.12 --with "kokoro-onnx>=0.4.9" --with "numpy>=1.26.0" "$SCRIPT_DIR/tts-server.py" --backend kokoro "$@"
    ;;
  *)
    echo "Unknown TTS_BACKEND: $BACKEND (use phonon, supertonic, or kokoro)" >&2
    exit 1
    ;;
esac
