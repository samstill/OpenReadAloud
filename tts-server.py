#!/usr/bin/env python3
"""
Lightweight local OpenAI-compatible TTS HTTP server supporting:
  1. phonon     (default: gradium/phonon-31m-en via `ptts`, Dec 2026, 64.5 MB Q8, Apache 2.0)
  2. supertonic (Supertone/supertonic-3 via `supertonic`, May 2026, 44.1 kHz ONNX, 31 langs)
  3. kokoro     (kokoro-v1.0.int8.onnx / kokoro-v1.0.onnx via `kokoro-onnx`)

Endpoints:
  GET  /health
  GET  /v1/models
  GET  /v1/audio/voices
  POST /v1/audio/speech   {"input": "...", "voice": "...", "speed": 1.0, "model": "..."}
"""

import os

# Tune CPU threads BEFORE importing ONNX Runtime / NumPy / ptts.
# On 2-core / 4-thread CPUs (e.g. Intel i3-1115G4), 2 intra-op threads avoid HT contention.
CPU_THREADS = os.environ.get("TTS_THREADS", "2")
os.environ.setdefault("OMP_NUM_THREADS", CPU_THREADS)
os.environ.setdefault("MKL_NUM_THREADS", CPU_THREADS)
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")

import argparse
import io
import json
import sys
import threading
import urllib.request
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np


def samples_to_wav_bytes(samples: np.ndarray, sample_rate: int) -> bytes:
    arr = np.asarray(samples, dtype=np.float32).squeeze()
    if arr.ndim > 1:
        arr = arr.reshape(-1)
    pcm = (np.clip(arr, -1.0, 1.0) * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


class PhononBackend:
    def __init__(self, model_id: str, lang: str, quant: str):
        import ptts

        threads = int(os.environ.get("PHONON_THREADS", "4"))
        ptts.set_num_threads(threads)
        self.model_id = model_id or "hf://gradium/phonon-31m-en"
        self.lang = lang or "en"
        self.quant = quant or "q8"
        print(
            f"[tts-server] Loading Phonon ({self.model_id}, quant={self.quant}, lang={self.lang}, threads={threads})...",
            file=sys.stderr,
            flush=True,
        )
        self.tts = ptts.TTS(self.model_id, lang=self.lang, quant=self.quant)
        self.sample_rate = int(self.tts.sample_rate)
        self.lock = threading.Lock()
        self.voices = sorted(getattr(self.tts, "voices", []) or [])
        print(f"[tts-server] Phonon ready @ {self.sample_rate} Hz!", file=sys.stderr, flush=True)

    def synthesize_wav(self, text: str, voice: str, speed: float, lang: str | None = None) -> bytes:
        chosen_voice = voice or "Zoey"
        with self.lock:
            pcm = self.tts.synth(text, voice=chosen_voice)
        return samples_to_wav_bytes(pcm, self.sample_rate)


class SupertonicBackend:
    def __init__(self, total_steps: int = 8):
        from supertonic import TTS

        self.model_id = "Supertone/supertonic-3"
        self.total_steps = total_steps
        print(f"[tts-server] Loading Supertonic 3 (steps={self.total_steps})...", file=sys.stderr, flush=True)
        self.tts = TTS(auto_download=True)
        self.sample_rate = int(getattr(self.tts, "sample_rate", 44100))
        self.voices = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"]
        self.style_cache = {}
        self.lock = threading.Lock()
        print(f"[tts-server] Supertonic 3 ready @ {self.sample_rate} Hz!", file=sys.stderr, flush=True)

    def synthesize_wav(self, text: str, voice: str, speed: float, lang: str | None = None) -> bytes:
        chosen_voice = voice if voice in self.voices else "F1"
        clamped_speed = max(0.7, min(2.0, float(speed or 1.0)))
        chosen_lang = lang or "en"
        with self.lock:
            if chosen_voice not in self.style_cache:
                self.style_cache[chosen_voice] = self.tts.get_voice_style(voice_name=chosen_voice)
            style = self.style_cache[chosen_voice]
            wav, _ = self.tts.synthesize(
                text=text,
                voice_style=style,
                total_steps=self.total_steps,
                speed=clamped_speed,
                lang=chosen_lang,
                verbose=False,
            )
        return samples_to_wav_bytes(wav, self.sample_rate)


class KokoroBackend:
    RELEASE_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
    MODELS = {
        "int8": "kokoro-v1.0.int8.onnx",
        "fp32": "kokoro-v1.0.onnx",
    }
    VOICES_FILE = "voices-v1.0.bin"
    LANG_PREFIX_MAP = {
        "a": "en-us",
        "b": "en-gb",
        "e": "es",
        "f": "fr-fr",
        "h": "hi",
        "i": "it",
        "j": "ja",
        "p": "pt-br",
        "z": "cmn",
    }

    def __init__(self, model_dir: Path, variant: str):
        from kokoro_onnx import Kokoro

        model_name = self.MODELS.get(variant, self.MODELS["int8"])
        self.model_id = model_name
        self.model_path = model_dir / model_name
        self.voices_path = model_dir / self.VOICES_FILE
        self._download_if_missing(f"{self.RELEASE_BASE}/{model_name}", self.model_path)
        self._download_if_missing(f"{self.RELEASE_BASE}/{self.VOICES_FILE}", self.voices_path)

        print(f"[tts-server] Loading Kokoro ({model_name}, threads={CPU_THREADS})...", file=sys.stderr, flush=True)
        self.kokoro = Kokoro(str(self.model_path), str(self.voices_path))
        self.voices = sorted(self.kokoro.get_voices()) if hasattr(self.kokoro, "get_voices") else []
        self.lock = threading.Lock()
        print(f"[tts-server] Kokoro ready! Voices: {len(self.voices)}", file=sys.stderr, flush=True)

    @staticmethod
    def _download_if_missing(url: str, dest: Path) -> None:
        if dest.exists() and dest.stat().st_size > 1024:
            return
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        print(f"[tts-server] Downloading {dest.name} -> {dest}", file=sys.stderr, flush=True)
        req = urllib.request.Request(url, headers={"User-Agent": "obsidian-read-aloud/1.1"})
        with urllib.request.urlopen(req, timeout=180) as resp, open(tmp, "wb") as out:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                out.write(chunk)
        tmp.replace(dest)

    def synthesize_wav(self, text: str, voice: str, speed: float, lang: str | None = None) -> bytes:
        chosen_voice = voice or "af_heart"
        if self.voices and chosen_voice not in self.voices:
            chosen_voice = "af_heart" if "af_heart" in self.voices else self.voices[0]
        chosen_lang = lang or self.LANG_PREFIX_MAP.get(chosen_voice[0].lower(), "en-us")
        clamped_speed = max(0.5, min(2.0, float(speed or 1.0)))
        with self.lock:
            samples, sr = self.kokoro.create(
                text=text,
                voice=chosen_voice,
                speed=clamped_speed,
                lang=chosen_lang,
            )
        return samples_to_wav_bytes(samples, sr)


def make_handler(backend, backend_name: str):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _send_cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

        def _send_json(self, code: int, payload: dict):
            body = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self._send_cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            self.send_response(204)
            self._send_cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            path = self.path.split("?")[0]
            if path in ("/health", "/"):
                self._send_json(
                    200,
                    {
                        "status": "ok",
                        "backend": backend_name,
                        "model": backend.model_id,
                        "voices_count": len(backend.voices),
                    },
                )
            elif path == "/v1/models":
                self._send_json(
                    200,
                    {
                        "object": "list",
                        "data": [{"id": backend.model_id, "object": "model", "owned_by": "local"}],
                    },
                )
            elif path in ("/v1/audio/voices", "/voices"):
                self._send_json(200, {"voices": backend.voices})
            else:
                self._send_json(404, {"error": "Not found"})

        def do_POST(self):
            path = self.path.split("?")[0]
            if path != "/v1/audio/speech":
                self._send_json(404, {"error": "Not found"})
                return

            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length) if length > 0 else b"{}"
                data = json.loads(raw.decode("utf-8"))
            except Exception as exc:
                self._send_json(400, {"error": f"Invalid JSON: {exc}"})
                return

            text = (data.get("input") or "").strip()
            if not text:
                self._send_json(400, {"error": "Missing 'input' text"})
                return

            voice = data.get("voice", "")
            speed = data.get("speed", 1.0)
            lang = data.get("lang")

            try:
                wav_bytes = backend.synthesize_wav(text, voice=voice, speed=speed, lang=lang)
            except Exception as exc:
                self._send_json(500, {"error": f"TTS synthesis failed: {exc}"})
                return

            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(wav_bytes)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                self.wfile.write(wav_bytes)
            except BrokenPipeError:
                pass

        def log_message(self, fmt, *args):
            pass

    return Handler


def main():
    parser = argparse.ArgumentParser(description="Unified local TTS server (Phonon / Supertonic / Kokoro)")
    parser.add_argument("--backend", choices=["phonon", "supertonic", "kokoro"], default=os.environ.get("TTS_BACKEND", "phonon"))
    parser.add_argument("--host", default=os.environ.get("TTS_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("TTS_PORT", "8880")))
    parser.add_argument("--model", default=os.environ.get("TTS_MODEL", "hf://gradium/phonon-31m-en"))
    parser.add_argument("--lang", default=os.environ.get("TTS_LANG", "en"))
    parser.add_argument("--quant", default=os.environ.get("TTS_QUANT", "q8"))
    parser.add_argument("--variant", choices=["int8", "fp32"], default=os.environ.get("KOKORO_VARIANT", "int8"))
    parser.add_argument("--steps", type=int, default=int(os.environ.get("SUPERTONIC_STEPS", "8")))
    parser.add_argument("--model-dir", default=os.environ.get("KOKORO_MODEL_DIR", str(Path.home() / ".local/share/kokoro-tts")))
    args = parser.parse_args()

    if args.backend == "phonon":
        backend = PhononBackend(model_id=args.model, lang=args.lang, quant=args.quant)
    elif args.backend == "supertonic":
        backend = SupertonicBackend(total_steps=args.steps)
    else:
        backend = KokoroBackend(model_dir=Path(args.model_dir), variant=args.variant)

    server = ThreadingHTTPServer((args.host, args.port), make_handler(backend, args.backend))
    print(f"[tts-server] Listening on http://{args.host}:{args.port} (backend={args.backend})", file=sys.stderr, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[tts-server] Shutting down.", file=sys.stderr, flush=True)
        server.server_close()


if __name__ == "__main__":
    main()
