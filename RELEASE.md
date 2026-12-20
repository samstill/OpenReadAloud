# Release checklist — Read Aloud AI

Repo root must contain `manifest.json`, `main.js`, `styles.css`, `README.md`, `LICENSE`.

1. Create a public GitHub repository (suggested name: `obsidian-read-aloud-ai`) and push this folder's contents to `main`.
2. Create a GitHub release tagged exactly `1.1.0` (must match `manifest.json`); the included workflow does this automatically on tag push.
3. Attach these files as individual release assets:
   - `main.js`
   - `manifest.json`
   - `styles.css`
4. Submit at <https://community.obsidian.md> with GitHub connected, using plugin id `open-read-aloud`.

Notes:

- `tts-server.py` and `start-tts.sh` are included in the repo for manual installs but are not part of the standard Obsidian release download. The README explains this and documents the Web Speech fallback.
- The display name "Read Aloud AI" is distinct from the existing community plugin "Read Aloud" (Laszlo Repassy), and the id `open-read-aloud` was confirmed unused in the official plugin list on 20 Dec 2026.
- `isDesktopOnly` is `true` because local server auto-start uses Node `child_process`.
