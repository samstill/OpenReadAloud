# Read Aloud AI

Read your Obsidian notes, Copilot replies, and selected text aloud using local neural voices — or your browser's built-in speech synthesis.

A speaker button sits in every note's header, a floating pill follows your selection, and Copilot responses get their own read-aloud control. Everything is synthesized locally; no text is sent to a third-party service.

- **Author:** Harshit Padha
- **Plugin ID:** `open-read-aloud`
- **Version:** 1.0.0
- **Minimum Obsidian:** 1.4.0

## Features

- **Document header button** — speaker icon in the top-right of each Markdown note, with an adjacent skip-non-prose toggle.
- **Selection pill** — highlight any text to reveal a floating Read Aloud pill; also available as a right-click menu action.
- **Copilot integration** — read-aloud buttons injected into Copilot chat responses, with tables, code blocks, and source chips excluded from speech.
- **Local TTS server** — an OpenAI-compatible HTTP server (`http://127.0.0.1:8880`) supporting Phonon, Supertonic and Kokoro voices.
- **Managed auto-start** — Obsidian Desktop launches and monitors the server for you; Web Speech is used as a fallback if the local engine fails.
- **Live highlighting** — the current line/block, and each word as it is spoken (karaoke style), is highlighted in live preview, reading mode and selections, and scrolled into view while a note is read aloud.
- **One-click local setup** — a settings button and command that install `uv` if missing, make the server scripts executable, and download/verify the selected model.
- **Clean speech text** — strips frontmatter, comments, fenced code, tables and other non-prose blocks before synthesis.

## Requirements

- **Obsidian Desktop 1.4.0 or newer.** Local server auto-start needs Node's `child_process`, so mobile can use Web Speech mode only.
- **`uv`** installed and on `PATH` for the local engines:
  ```bash
  curl -LsSf https://astral.sh/uv/install.sh | sh   # Linux / macOS
  ```
  On Arch Linux, `sudo pacman -S uv` works too. Verify with `uv --version`.
- **Internet on first launch only** — `uv` fetches Python packages and the Phonon model (~64.5 MB) from Hugging Face. Later runs work offline.

## Installation

### From the community directory (once published)

Search for **Read Aloud AI** in **Settings → Community plugins → Browse**, install, and enable it.

### Manual install

1. Download the latest release assets: `main.js`, `manifest.json`, `styles.css`.
2. Create `<YourVault>/.obsidian/plugins/open-read-aloud/` and place those files directly inside it.
3. To use the local neural engines, also copy `tts-server.py` and optionally `start-tts.sh` from this repository into that same folder (see note below).
4. On Linux/macOS, make the scripts executable:
   ```bash
   chmod +x "<YourVault>/.obsidian/plugins/open-read-aloud/tts-server.py" \
            "<YourVault>/.obsidian/plugins/open-read-aloud/start-tts.sh"
   ```
5. Fully restart Obsidian (so it inherits the updated `PATH` after installing `uv`), then enable the plugin in **Settings → Community plugins**.

> **Important for community installs:** Obsidian only downloads the three standard release assets. The Python server script is not downloaded automatically. Copy `tts-server.py` into the plugin folder manually to use Phonon/Supertonic/Kokoro, or select **Web Speech** in settings for zero setup. The plugin detects a missing script and falls back to Web Speech rather than erroring.

## First run (one-click setup)

Open **Settings → Read Aloud AI** and click **Download model & set up**. It will:

1. Check for `uv` and install it via the official installer if missing.
2. Make `tts-server.py` and `start-tts.sh` executable.
3. Start the local server for the selected engine, which downloads and caches the model (first run takes 1–2 minutes).
4. Report the ready backend and model when the health check passes.

You can also run **Read Aloud AI: One-click setup (install uv, download model)** from the command palette. With `autoStartServer` enabled, normal playback starts the server automatically too. Check readiness with:

```bash
curl http://127.0.0.1:8880/health
# {"status":"ok","backend":"phonon","model":"hf://gradium/phonon-31m-en",...}
```

## Usage

- **Active note:** click the speaker button in the note header, or the skip-non-prose button beside it.
- **Selection:** highlight text and click the floating pill, or right-click → **Read aloud selection**. The selected text is highlighted word by word as it is read.
- **Copilot:** click the Read Aloud button on a Copilot response.
- **Command palette (`Ctrl/Cmd + P`):**
  - `Read Aloud AI: Read aloud active document`
  - `Read Aloud AI: Read aloud selection`
  - `Read Aloud AI: Stop reading aloud`
  - `Read Aloud AI: Toggle skip tables, charts, and code blocks`
  - `Read Aloud AI: Toggle read-aloud line highlighting`
  - `Read Aloud AI: Toggle spoken-word highlighting`
  - `Read Aloud AI: One-click setup (install uv, download model)`

## Settings

| Setting | Default | Purpose |
|---|---|---|
| Engine | `phonon` | `phonon`, `supertonic`, `kokoro`, or `webspeech` |
| TTS endpoint | `http://127.0.0.1:8880/v1/audio/speech` | Local server address |
| Phonon model | `hf://gradium/phonon-31m-en` | Model used by the Phonon backend |
| Voice | `Zoey` | Engine-specific voice name |
| Speed | `1.0` | Playback rate |
| Prefetch count | `2` | Audio chunks buffered ahead |
| Skip non-prose blocks | on | Ignore code, tables, charts |
| Auto-start server | on | Launch the local server with Obsidian |
| Web Speech fallback | on | Use browser TTS if the server is unavailable |
| Selection pill | on | Show the floating selection control |
| Highlight current line | on | Highlight and scroll to the line/block being spoken |
| Highlight the spoken word | on | Highlight each word as it is read (works in live preview, reading mode and selections) |

Voices by engine: Phonon (12 voices, e.g. `Zoey`, `Juniper`), Supertonic (`F1`–`F5`, `M1`–`M5`), Kokoro (`af_heart`, etc.).

## Running the server manually

```bash
cd "<YourVault>/.obsidian/plugins/open-read-aloud"
./start-tts.sh                       # phonon (default)
TTS_BACKEND=supertonic ./start-tts.sh
TTS_BACKEND=kokoro ./start-tts.sh
```

Or with `uv` directly, on any OS:

```bash
uv run --with "ptts>=0.8.5" --with "numpy>=1.26.0" \
  tts-server.py --backend phonon --port 8880 \
  --model hf://gradium/phonon-31m-en
```

## Network and file access

This plugin:

- Starts a local HTTP server bound to `127.0.0.1:8880` and sends the note/selection text to it.
- Uses `uv` to download Python packages (`ptts`, `numpy`, or `supertonic`/`kokoro-onnx`) and downloads a TTS model from Hugging Face on first run.
- Reads note, selection and Copilot-response text, and writes a small `data.json` settings file inside its own plugin folder.
- Optionally uses the browser's Web Speech API, which sends text to the operating system's speech service.

No readable content is uploaded to any remote server. Changing the endpoint setting to a remote URL is possible but not required.

## Troubleshooting

- **"Failed to launch uv"** — confirm `uv --version` works in a terminal, then fully quit and reopen Obsidian. `main.js` checks `/usr/bin/uv` and then `PATH`.
- **Port 8880 in use** — change the endpoint port in settings (e.g. `http://127.0.0.1:8881/v1/audio/speech`).
- **No audio / slow first response** — wait for the initial model download, or run the `uv` command above in a terminal to see progress.

## License

MIT © 2026 Harshit Padha. See [LICENSE](./LICENSE).
