# Read Aloud AI

Read your Obsidian notes, Copilot replies, and selected text aloud using local neural voices, OpenAI-compatible Cloud TTS models, or your browser's built-in speech synthesis — with optional **context-aware rewriting** for Markdown tables, inline LaTeX formulas, pipes, and Unicode math.

A speaker button sits in every note's header (with **Pause / Resume**), a floating pill follows your selection, and Copilot responses get their own read-aloud control. Local engines run fully offline; cloud TTS and context-aware LLM providers are optional and configured by you.

- **Author:** Harshit Padha
- **Plugin ID:** `open-read-aloud`
- **Version:** 1.2.0
- **Minimum Obsidian:** 1.4.0

## Features

- **Document header button with Pause / Resume** — speaker icon in the top-right of each Markdown note; pauses right where you are so you can take notes or internalize a concept, then resumes seamlessly.
- **Selection pill** — highlight any text (including rendered tables in Reading Mode or Copilot chat) to reveal a floating Read Aloud pill; also available as a right-click menu action.
- **Copilot integration** — read-aloud buttons injected into Copilot chat responses, with full Markdown & context-aware support and Pause / Resume.
- **Local & Cloud TTS engines** — supports local **Phonon 31M**, **Supertonic 3**, **Kokoro 82M**, **Cloud TTS** (OpenAI-compatible `/v1/audio/speech` such as `gpt-4o-mini-tts` with speaking instructions), and **Web Speech API** fallback.
- **Context-Aware Reading (Tables, Formulas & Symbols)** — optional near-realtime rewriting via any OpenAI-compatible `/v1/chat/completions` provider (**IFM Cloud `K2-Horizon-375B-A23B`**, **Local Ollama `qwen3:1.7b`**, **OpenAI `gpt-4o-mini`**, **Google Gemini `gemini-2.5-flash`**, **Groq `llama-3.1-8b-instant`**, or custom). Plain sentences play immediately while tables, formulas, pipes, and Unicode math are rewritten in the background and cached.
- **Zero-latency built-in cleaner** — converts Unicode mathematical italics (`𝑂(𝑛)` → `Big O of n`), superscripts (`𝑛²` → `n squared`), common LaTeX (`\frac`, `\sqrt`, Greek letters), conditional probability pipes (`P(A|B)` → `P of A given B`), and operators (`||`, `&&`, `->`, `<=`, `>=`) even offline. Also strips embedded videos (`<iframe>`, `<video>`, `<audio>`, `![[video.mp4]]`, YouTube/Vimeo links).
- **Managed auto-start** — Obsidian Desktop launches and monitors the local server for you; Web Speech is used as a fallback if the engine fails.
- **High-contrast live highlighting** — warm, blend-mode-aware line and word highlighting tuned for both Light and Dark themes (skipped on LLM-rewritten blocks so highlights never drift).
- **One-click local setup** — a settings button and command that install `uv` if missing, make the server scripts executable, and download/verify the selected local model.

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

- **Active note:** click the speaker button in the note header. Click it again while reading to **pause**, and click again to **resume** from the exact same spot.
- **Selection:** highlight text (including rendered tables in Reading Mode or Copilot chat) and click the floating pill, or right-click → **Read aloud selection**.
- **Copilot:** click the Read Aloud button on a Copilot response (supports Pause / Resume and context-aware tables/formulas).
- **Command palette (`Ctrl/Cmd + P`):**
  - `Read Aloud AI: Read aloud active document`
  - `Read Aloud AI: Read aloud selection`
  - `Read Aloud AI: Stop reading aloud`
  - `Read Aloud AI: Toggle skip tables, charts, and code blocks`
  - `Read Aloud AI: Toggle read-aloud line highlighting`
  - `Read Aloud AI: Toggle spoken-word highlighting`
  - `Read Aloud AI: One-click setup (install uv, download model)`

## Settings

Settings are organized into four sections: **Voice Engine**, **Context-Aware Reading**, **Playback & Highlighting**, and **Local TTS Server** *(shown only when a local engine is selected)*.

| Setting | Default | Purpose |
|---|---|---|
| Engine | `phonon` | `phonon`, `supertonic`, `kokoro`, `cloud`, or `webspeech` |
| Cloud TTS Endpoint / Key / Model / Voice / Format / Instructions | `https://api.openai.com/v1/audio/speech` | OpenAI-compatible `/v1/audio/speech` settings (supports `gpt-4o-mini-tts` speaking instructions) |
| Voice | `Zoey` | Local engine-specific voice name |
| Speed | `1.0` | Playback rate |
| Context-Aware Mode | `off` | `off`, `tables` (Smart: tables, formulas & symbols — near-realtime), or `full` |
| Context Model Provider | `ollama` | Presets: `ifm`, `ollama`, `openai`, `gemini`, `groq`, or `custom` |
| Context Endpoint / Key / Model | `http://127.0.0.1:11434/v1/chat/completions` | OpenAI-compatible `/v1/chat/completions` endpoint; auto-sets `reasoning_effort: "low"` for IFM and strips reasoning tags (`<think>`, `</ifm\|think>`) |
| Summarize code, diagrams & display math | off | Overrides skipping for fenced code/mermaid/`$$math$$` blocks when in Smart mode |
| Context System Prompt | Built-in | Custom prompt with one-click reset button + **Test Table Rewrite** preview |
| Prefetch count | `2` | Audio chunks buffered ahead (HTTP engines only) |
| Skip non-prose blocks | on | Skips fenced code, diagrams, display math, and media embeds (tables are still read in Smart mode) |
| Selection pill | on | Show the floating selection control |
| Highlight current line | on | High-contrast active line highlight |
| Highlight the spoken word | on | High-contrast blend-mode word highlight (skipped on LLM-rewritten blocks to prevent drift) |
| Web Speech fallback | on | Use browser TTS if the local or cloud engine fails |
| Local TTS endpoint / Auto-start / Setup / Status | `http://127.0.0.1:8880/v1/audio/speech` | Local server controls (hidden on Cloud TTS / Web Speech) |

Voices by engine: Phonon (12 voices, e.g. `Zoey`, `Juniper`), Supertonic (`F1`–`F5`, `M1`–`M5`), Kokoro (`af_heart`, etc.), Cloud TTS (e.g. `coral`, `alloy`, `nova`, `sage`, or any custom provider voice).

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

No readable content is uploaded to any remote server unless you explicitly enable **Cloud TTS** or **Context-Aware Reading** with a remote endpoint (such as IFM, OpenAI, Gemini, or Groq). Local engines (`phonon`, `supertonic`, `kokoro`) and local Ollama stay entirely on your machine.

## Troubleshooting

- **"Failed to launch uv"** — confirm `uv --version` works in a terminal, then fully quit and reopen Obsidian. `main.js` checks `/usr/bin/uv` and then `PATH`.
- **Port 8880 in use** — change the endpoint port in settings (e.g. `http://127.0.0.1:8881/v1/audio/speech`).
- **No audio / slow first response** — wait for the initial model download, or run the `uv` command above in a terminal to see progress.

## License

MIT © 2026 Harshit Padha. See [LICENSE](./LICENSE).
