"use strict";

const { Plugin, PluginSettingTab, Setting, Notice, MarkdownView } = require("obsidian");

let childProcess = null;
let nodePath = null;
let nodeFs = null;
try {
  if (typeof process !== "undefined" && process.versions && process.versions.node) {
    childProcess = require("child_process");
    nodePath = require("path");
    nodeFs = require("fs");
  }
} catch (_) {
  // Non-Node environment (mobile)
}

const ICON_SPEAKER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`;
const ICON_STOP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"></rect></svg>`;
const ICON_SKIP_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="3" y1="10" x2="21" y2="10"></line><line x1="9" y1="10" x2="9" y2="20"></line></svg>`;
const ICON_SKIP_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="3" y1="10" x2="21" y2="10"></line><line x1="9" y1="10" x2="9" y2="20"></line><line x1="2" y1="2" x2="22" y2="22"></line></svg>`;

const PHONON_VOICES = [
  { id: "Zoey", label: "Zoey (US Female - Warm, Natural)" },
  { id: "Harper", label: "Harper (US Female - Clear)" },
  { id: "Juniper", label: "Juniper (US Female - Expressive)" },
  { id: "Everly", label: "Everly (US Female - Calm, Study)" },
  { id: "Hadley", label: "Hadley (US Female - Soft)" },
  { id: "Easton", label: "Easton (US Male - Natural)" },
  { id: "Micah", label: "Micah (US Male - Balanced)" },
  { id: "Trevor", label: "Trevor (US Male - Crisp)" },
  { id: "Maeve", label: "Maeve (UK Female - Clear)" },
  { id: "Freya", label: "Freya (UK Female - Warm)" },
  { id: "Alfie", label: "Alfie (UK Male - Balanced)" },
  { id: "Edwin", label: "Edwin (UK Male - Deep)" },
];

const SUPERTONIC_VOICES = [
  { id: "F1", label: "F1 (Female - Clear, Neutral)" },
  { id: "F2", label: "F2 (Female - Warm)" },
  { id: "F3", label: "F3 (Female - Bright)" },
  { id: "F4", label: "F4 (Female - Soft)" },
  { id: "F5", label: "F5 (Female - Expressive)" },
  { id: "M1", label: "M1 (Male - Balanced)" },
  { id: "M2", label: "M2 (Male - Deep)" },
  { id: "M3", label: "M3 (Male - Crisp)" },
  { id: "M4", label: "M4 (Male - Calm)" },
  { id: "M5", label: "M5 (Male - Narrative)" },
];

const KOKORO_VOICES = [
  { id: "af_heart", label: "Heart (US Female - Warm, Natural)" },
  { id: "af_bella", label: "Bella (US Female - Clear, Expressive)" },
  { id: "af_sarah", label: "Sarah (US Female - Calm, Study)" },
  { id: "af_nicole", label: "Nicole (US Female - Soft)" },
  { id: "af_sky", label: "Sky (US Female - Crisp)" },
  { id: "am_michael", label: "Michael (US Male - Balanced)" },
  { id: "am_adam", label: "Adam (US Male - Deep)" },
  { id: "bf_emma", label: "Emma (UK Female - Clear)" },
  { id: "bf_isabella", label: "Isabella (UK Female - Soft)" },
  { id: "bm_george", label: "George (UK Male - Warm)" },
  { id: "bm_lewis", label: "Lewis (UK Male - Crisp)" },
];

const DEFAULT_VOICE_BY_ENGINE = {
  phonon: "Zoey",
  supertonic: "F1",
  kokoro: "af_heart",
  webspeech: "",
};

const DEFAULT_SETTINGS = {
  engine: "phonon", // "phonon" | "supertonic" | "kokoro" | "webspeech"
  ttsEndpoint: "http://127.0.0.1:8880/v1/audio/speech",
  phononModel: "hf://gradium/phonon-31m-en",
  kokoroVariant: "int8", // "int8" | "fp32"
  voice: "Zoey",
  speed: 1.0,
  prefetchCount: 2,
  skipNonProseBlocks: true,
  autoStartServer: true,
  autoFallbackToWebSpeech: true,
  showSelectionPill: true,
  highlightCurrentLine: true,
  highlightCurrentWord: true,
};

/**
 * Normalize Markdown or rendered response text into clean, natural-sounding speech text.
 */
function cleanTextForSpeech(rawText, options = {}) {
  const { isMarkdown = true, skipNonProseBlocks = true } = options;
  if (!rawText) return "";

  let text = String(rawText).replace(/\r\n/g, "\n");

  if (isMarkdown) {
    // Strip YAML frontmatter
    text = text.replace(/^---\s*\n[\s\S]*?\n---\s*(?:\n|$)/, "");
    // Strip HTML comments & Obsidian %%comments%%
    text = text.replace(/<!--[\s\S]*?-->/g, "");
    text = text.replace(/%%[\s\S]*?%%/g, "");

    if (skipNonProseBlocks) {
      // Skip fenced blocks (charts, mermaid, dataview, code blocks, etc.)
      text = text.replace(/```[\w-]*[ \t]*\n[\s\S]*?```/g, "\n");
      // Skip display math blocks $$...$$
      text = text.replace(/\$\$[\s\S]*?\$\$/g, "\n");
      // Skip Markdown tables (header + separator + body rows)
      text = text.replace(
        /^[ \t]*\|.*\|[ \t]*\n[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*(?:\n[ \t]*\|.*\|[ \t]*)*/gm,
        "\n"
      );
      // Skip Obsidian embeds & images
      text = text.replace(/!\[\[([^\]]+)\]\]/g, "");
      text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, "");
    } else {
      // Read fenced blocks cleanly without backtick markers
      text = text.replace(/```[\w-]*\n([\s\S]*?)```/g, "\n$1\n");
      text = text.replace(/!\[\[([^\]]+)\]\]/g, "");
      text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1");
    }

    // Inline code backticks
    text = text.replace(/`([^`]+)`/g, "$1");
    // Obsidian wikilinks [[target|alias]] and [[target]]
    text = text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2");
    text = text.replace(/\[\[([^\]]+)\]\]/g, (_, target) => target.replace(/#/g, ", "));
    // Markdown links [label](url)
    text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    // Callouts [!note] Title -> Title
    text = text.replace(/^[ \t]*>[ \t]*\[![\w-]+\][+-]?[ \t]*(.*)$/gm, "$1.");
    // Headings -> ensure a pause at the end
    text = text.replace(/^[ \t]*#{1,6}[ \t]+(.+)$/gm, "$1.");
    // Blockquotes & list markers & checkboxes
    text = text.replace(/^[ \t]*>[ \t]?/gm, "");
    text = text.replace(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]*/gm, "");
    text = text.replace(/^[ \t]*[-*+][ \t]+/gm, "");
    text = text.replace(/^[ \t]*\d+\.[ \t]+/gm, "");
    // Horizontal rules
    text = text.replace(/^[ \t]*(?:[-*_]){3,}[ \t]*$/gm, "");
    // Table separator rows & pipes (when skipNonProseBlocks is off)
    text = text.replace(/^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/gm, "");
    text = text.replace(/^[ \t]*\|[ \t]*/gm, "").replace(/[ \t]*\|[ \t]*$/gm, "");
    text = text.replace(/[ \t]*\|[ \t]*/g, ", ");
    // Bold / italic / strikethrough / highlight
    text = text.replace(/(\*\*|__|~~|==)([\s\S]*?)\1/g, "$2");
    text = text.replace(/(\*|_)([^\s*_][\s\S]*?[^\s*_]|[^\s*_])\1/g, "$2");
    // Footnote markers [^1]
    text = text.replace(/\[\^\d+\]/g, "");
  }

  // Strip raw URLs so TTS doesn't spell out https://...
  text = text.replace(/\(\s*https?:\/\/[^\s)]+\s*\)/gi, "");
  text = text.replace(/https?:\/\/\S+/gi, "link");
  // Clean citation brackets like [1], [1, 2]
  text = text.replace(/\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g, "");
  // Normalize excessive punctuation/whitespace
  text = text.replace(/[ \t]+/g, " ");
  text = text.replace(/\n{2,}/g, "\n\n");
  text = text.trim();

  return text;
}

/**
 * Split text into balanced sentence-sized chunks for low-latency gapless playback.
 */
function splitIntoSpeechChunks(text, maxChars = 210) {
  if (!text) return [];

  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const rawSentences = [];
  for (const para of paragraphs) {
    // Ensure paragraph ends with terminal punctuation for natural pause
    const normalized = /[.!?;:।]$/.test(para) ? para : `${para}.`;
    const parts = normalized.split(/(?<=[.!?।])\s+/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (trimmed.length <= maxChars) {
        rawSentences.push(trimmed);
      } else {
        // Sub-split very long sentences at clause boundaries or word boundaries
        const clauses = trimmed.split(/(?<=[,;:])\s+/);
        let buf = "";
        for (const clause of clauses) {
          if (buf && buf.length + clause.length + 1 > maxChars) {
            rawSentences.push(buf.trim());
            buf = clause;
          } else {
            buf = buf ? `${buf} ${clause}` : clause;
          }
        }
        if (buf.trim()) {
          // Hard wrap if a single clause is still > maxChars
          let rest = buf.trim();
          while (rest.length > maxChars) {
            let cut = rest.lastIndexOf(" ", maxChars);
            if (cut < Math.floor(maxChars * 0.4)) cut = maxChars;
            rawSentences.push(rest.slice(0, cut).trim());
            rest = rest.slice(cut).trim();
          }
          if (rest) rawSentences.push(rest);
        }
      }
    }
  }

  // Merge tiny fragments (< 45 chars) into neighbors up to maxChars for smoother prosody
  const merged = [];
  for (const sentence of rawSentences) {
    if (
      merged.length > 0 &&
      (merged[merged.length - 1].length < 45 || sentence.length < 30) &&
      merged[merged.length - 1].length + sentence.length + 1 <= maxChars
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${sentence}`;
    } else {
      merged.push(sentence);
    }
  }

  return merged;
}

/**
 * Build speech chunks that remember the source line, so the active line can be highlighted
 * while it is being spoken. Only used for documents; other sources keep plain chunks.
 */
function splitIntoSpeechChunksWithLines(
  rawText,
  { skipNonProseBlocks = true, maxChars = 210 } = {}
) {
  if (!rawText) return [];
  const lines = String(rawText).replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inFence = false;
  let inFrontmatter = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (i === 0 && /^\s*---\s*$/.test(raw)) {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (/^\s*---\s*$/.test(raw)) inFrontmatter = false;
      continue;
    }
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (skipNonProseBlocks && (/^\s*\|/.test(raw) || /^\s*\$\$/.test(raw))) continue;

    const cleaned = cleanTextForSpeech(raw, {
      isMarkdown: true,
      skipNonProseBlocks: false,
    }).trim();
    if (!cleaned) continue;

    for (const part of splitIntoSpeechChunks(cleaned, maxChars)) {
      out.push({ text: part, line: i, source: cleaned });
    }
  }
  return out;
}

class ReadAloudPlugin extends Plugin {
  async onload() {
    await this.loadSettings();

    this.activeSession = null;
    this.sessionSeq = 0;
    this.serverProc = null;
    this.serverStartingPromise = null;
    this.copilotObserver = null;
    this.copilotScanScheduled = false;
    this.selectionTimer = null;
    this.selectionPills = new WeakMap();
    this.trackedDocs = new Set();
    this.idCounter = 0;

    // 1. Register commands
    this.addCommand({
      id: "read-aloud-document",
      name: "Read aloud active document",
      callback: () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view || !view.file) {
          new Notice("Open a Markdown document to read aloud.");
          return;
        }
        this.toggleDocumentReadAloud(view);
      },
    });

    this.addCommand({
      id: "read-aloud-selection",
      name: "Read aloud selection",
      callback: () => {
        const selected = this.getAnySelectedText(document);
        if (!selected) {
          new Notice("Select some text first.");
          return;
        }
        this.playText({
          text: selected,
          sourceType: "selection",
          sourceId: "selection-cmd",
          isMarkdown: true,
        });
      },
    });

    this.addCommand({
      id: "stop-read-aloud",
      name: "Stop reading aloud",
      callback: () => this.stopPlayback(),
    });

    this.addCommand({
      id: "toggle-skip-non-prose",
      name: "Toggle skip tables, charts, and code blocks",
      callback: () => this.toggleSkipNonProseBlocks(),
    });

    this.addCommand({
      id: "toggle-line-highlight",
      name: "Toggle read-aloud line highlighting",
      callback: async () => {
        this.settings.highlightCurrentLine = !this.settings.highlightCurrentLine;
        await this.saveSettings();
        if (!this.settings.highlightCurrentLine && this.activeSession) {
          this.clearLineHighlight(this.activeSession);
        }
        new Notice(
          this.settings.highlightCurrentLine
            ? "Read Aloud: line highlighting on"
            : "Read Aloud: line highlighting off"
        );
      },
    });

    this.addCommand({
      id: "toggle-word-highlight",
      name: "Toggle spoken-word highlighting",
      callback: async () => {
        this.settings.highlightCurrentWord = !this.settings.highlightCurrentWord;
        await this.saveSettings();
        if (!this.settings.highlightCurrentWord && this.activeSession) {
          this.stopWordClock(this.activeSession);
        }
        new Notice(
          this.settings.highlightCurrentWord
            ? "Read Aloud: word highlighting on"
            : "Read Aloud: word highlighting off"
        );
      },
    });

    this.addCommand({
      id: "one-click-setup",
      name: "One-click setup (install uv, download model)",
      callback: () => this.oneClickSetup(),
    });

    // 2. Editor context menu for selections
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor) => {
        const selected = editor.getSelection()?.trim();
        if (!selected) return;
        menu.addItem((item) => {
          item
            .setTitle("Read aloud selection")
            .setIcon("volume-2")
            .onClick(() => {
              this.playText({
                text: selected,
                sourceType: "selection",
                sourceId: "selection-menu",
                isMarkdown: true,
              });
            });
        });
      })
    );

    // 3. Watch workspace layout & active views for Document header and Copilot buttons
    this.registerEvent(this.app.workspace.on("layout-change", () => this.refreshAllUI()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.refreshAllUI()));
    this.registerEvent(this.app.workspace.on("file-open", () => this.refreshAllUI()));
    this.registerEvent(
      this.app.workspace.on("window-open", (_win, windowObj) => {
        if (windowObj?.document) {
          this.attachDocumentListeners(windowObj.document);
          this.refreshAllUI();
        }
      })
    );

    // 4. Settings tab
    this.addSettingTab(new ReadAloudSettingTab(this.app, this));

    // 5. Initial UI attachment once layout is ready
    this.app.workspace.onLayoutReady(() => {
      this.attachDocumentListeners(document);
      this.startCopilotObserver();
      this.refreshAllUI();

      if (this.isLocalServerEngine() && this.settings.autoStartServer) {
        this.ensureServerRunning({ silent: true }).catch(() => {});
      }
    });
  }

  onunload() {
    this.stopPlayback();
    try {
      document
        .querySelectorAll(".read-aloud-word-overlay")
        .forEach((el) => el.remove());
    } catch (_) {}
    if (this.copilotObserver) {
      this.copilotObserver.disconnect();
      this.copilotObserver = null;
    }
    if (this.selectionTimer) {
      clearTimeout(this.selectionTimer);
      this.selectionTimer = null;
    }

    for (const doc of this.getAllDocuments()) {
      doc
        .querySelectorAll(".read-aloud-btn, .read-aloud-skip-btn, .read-aloud-selection-pill")
        .forEach((el) => el.remove());
      doc.querySelectorAll(".read-aloud-force-visible").forEach((el) => el.classList.remove("read-aloud-force-visible"));
    }

    this.stopManagedServer();
  }

  async loadSettings() {
    const saved = (await this.loadData()) || {};
    if (saved.skipNonProseBlocks === undefined && saved.skipCodeBlocks !== undefined) {
      saved.skipNonProseBlocks = Boolean(saved.skipCodeBlocks);
    }
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
  }

  async toggleSkipNonProseBlocks() {
    this.settings.skipNonProseBlocks = !this.settings.skipNonProseBlocks;
    await this.saveSettings();
    this.syncButtonStates();
    new Notice(
      this.settings.skipNonProseBlocks
        ? "Read Aloud: Skipping tables, charts & code"
        : "Read Aloud: Reading all blocks"
    );
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  getAllDocuments() {
    const docs = new Set([document]);
    try {
      this.app.workspace.iterateAllLeaves((leaf) => {
        const doc = leaf.view?.containerEl?.ownerDocument;
        if (doc) docs.add(doc);
      });
    } catch (_) {}
    return Array.from(docs);
  }

  refreshAllUI() {
    this.injectDocumentButtons();
    this.scheduleCopilotScan();
    this.syncButtonStates();
  }

  // =========================================================================
  // 1. Document Header Integration (next to Reading / Editing view icon)
  // =========================================================================

  injectDocumentButtons() {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof MarkdownView)) return;

      const container = view.containerEl;
      const viewActions = container.querySelector(".view-header .view-actions");
      if (!viewActions) return;

      const docId = this.getDocumentKey(view, leaf);
      const modeToggle = this.findViewModeToggle(viewActions);

      let skipBtn = viewActions.querySelector(".read-aloud-skip-btn");
      if (!skipBtn) {
        skipBtn = container.ownerDocument.createElement("button");
        skipBtn.type = "button";
        skipBtn.className = "clickable-icon view-action read-aloud-skip-btn";
        skipBtn.setAttribute("data-tooltip-position", "bottom");
        skipBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.toggleSkipNonProseBlocks();
        });
        if (modeToggle) {
          modeToggle.insertAdjacentElement("beforebegin", skipBtn);
        } else {
          viewActions.prepend(skipBtn);
        }
      }

      let btn = viewActions.querySelector(".read-aloud-doc-btn");

      if (!btn) {
        btn = container.ownerDocument.createElement("button");
        btn.type = "button";
        btn.className = "clickable-icon view-action read-aloud-btn read-aloud-doc-btn";
        btn.setAttribute("aria-label", "Read document aloud");
        btn.setAttribute("data-tooltip-position", "bottom");
        btn.innerHTML = ICON_SPEAKER;

        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.toggleDocumentReadAloud(view, leaf);
        });

        // Place directly next to the Reading/Editing view toggle icon
        if (modeToggle) {
          modeToggle.insertAdjacentElement("beforebegin", btn);
        } else {
          viewActions.prepend(btn);
        }
      }

      btn.setAttribute("data-read-aloud-source", docId);
    });
  }

  findViewModeToggle(viewActions) {
    const buttons = Array.from(viewActions.querySelectorAll("button.view-action"));
    return (
      buttons.find((b) => {
        if (b.classList.contains("read-aloud-doc-btn")) return false;
        const label = (b.getAttribute("aria-label") || "").toLowerCase();
        return (
          label.includes("reading") ||
          label.includes("editing") ||
          label.includes("current view") ||
          label.includes("source mode")
        );
      }) ||
      buttons.find((b) => !b.classList.contains("read-aloud-doc-btn"))
    );
  }

  getDocumentKey(view, leaf) {
    const filePath = view.file?.path || "untitled";
    const leafId = leaf?.id || "leaf";
    return `doc:${leafId}:${filePath}`;
  }

  async toggleDocumentReadAloud(view, leaf = null) {
    const sourceId = this.getDocumentKey(view, leaf || view.leaf);
    if (this.isSessionActive("document", sourceId)) {
      this.stopPlayback();
      return;
    }

    let rawText = "";
    if (view.getMode && view.getMode() === "source" && view.editor) {
      rawText = view.editor.getValue();
    } else if (view.file) {
      rawText = await this.app.vault.cachedRead(view.file);
    } else if (view.editor) {
      rawText = view.editor.getValue();
    }

    if (!rawText || !rawText.trim()) {
      new Notice("This document is empty.");
      return;
    }

    await this.playText({
      text: rawText,
      sourceType: "document",
      sourceId,
      isMarkdown: true,
    });
  }

  // =========================================================================
  // 2. Copilot Response Integration (next to Copy icon)
  // =========================================================================

  startCopilotObserver() {
    if (this.copilotObserver) return;

    this.copilotObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList" && (m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
          this.scheduleCopilotScan();
          break;
        }
      }
    });

    this.copilotObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    this.scheduleCopilotScan();
  }

  scheduleCopilotScan() {
    if (this.copilotScanScheduled) return;
    this.copilotScanScheduled = true;
    requestAnimationFrame(() => {
      this.copilotScanScheduled = false;
      this.injectCopilotButtons();
      this.injectCopilotHeaderSkipButton();
      this.injectCopilotSelectionToolbarButtons();
      this.syncButtonStates();
    });
  }

  injectCopilotHeaderSkipButton() {
    for (const doc of this.getAllDocuments()) {
      const copilotRoots = doc.querySelectorAll('.workspace-leaf-content[data-type^="copilot-"]');
      for (const root of copilotRoots) {
        if (root.querySelector(".read-aloud-skip-btn")) continue;

        const anchorBtn =
          root.querySelector('button[aria-label="New chat"]') ||
          root.querySelector('button[aria-label="Copilot settings"]');
        const headerBar = anchorBtn?.parentElement;
        if (!headerBar) continue;

        const skipBtn = doc.createElement("button");
        skipBtn.type = "button";
        skipBtn.className =
          "clickable-icon read-aloud-skip-btn read-aloud-copilot-header-btn tw-bg-transparent tw-text-faint tw-outline-none hover:tw-bg-transparent hover:tw-text-normal";
        skipBtn.setAttribute("data-tooltip-position", "bottom");
        skipBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.toggleSkipNonProseBlocks();
        });

        headerBar.insertBefore(skipBtn, anchorBtn);
      }
    }
  }

  injectCopilotSelectionToolbarButtons() {
    for (const doc of this.getAllDocuments()) {
      const poppers = doc.querySelectorAll("[data-radix-popper-content-wrapper], [data-side]");
      let foundToolbar = false;

      for (const popper of poppers) {
        const flexBars = popper.querySelectorAll("div.tw-flex.tw-items-center.tw-gap-1");
        for (const bar of flexBars) {
          const addBtn = Array.from(bar.children).find(
            (el) => el.tagName === "BUTTON" && (el.textContent || "").trim() === "Add to chat"
          );
          if (!addBtn) continue;

          foundToolbar = true;
          if (bar.querySelector(".read-aloud-selection-toolbar-btn")) continue;

          const readBtn = doc.createElement("button");
          readBtn.type = "button";
          readBtn.className =
            "read-aloud-btn read-aloud-selection-toolbar-btn tw-inline-flex tw-items-center tw-justify-center hover:tw-bg-modifier-hover";
          readBtn.setAttribute("aria-label", "Read aloud selection");
          readBtn.setAttribute("data-tooltip-position", "top");
          readBtn.setAttribute("data-read-aloud-source", "selection-toolbar");
          readBtn.innerHTML = ICON_SPEAKER;

          readBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();

            if (this.isSessionActive("selection", "selection-toolbar")) {
              this.stopPlayback();
              return;
            }

            const selected = this.getAnySelectedText(doc);
            if (!selected) {
              new Notice("Select some text first.");
              return;
            }

            this.playText({
              text: selected,
              sourceType: "selection",
              sourceId: "selection-toolbar",
              isMarkdown: true,
            });
          });

          bar.appendChild(readBtn);
        }
      }

      if (foundToolbar) {
        this.hideSelectionPill(doc);
      }
    }
  }

  injectCopilotButtons() {
    for (const doc of this.getAllDocuments()) {
      const copyButtons = doc.querySelectorAll(
        'button[aria-label="Copy"], button[aria-label="Copy to clipboard"]'
      );

      for (const copyBtn of copyButtons) {
        if (!this.isCopilotAssistantCopyButton(copyBtn)) continue;

        const parent = copyBtn.parentElement;
        if (!parent) continue;

        const msgContainer = this.findCopilotMessageContainer(copyBtn);
        const sourceId = this.getOrAssignCopilotId(msgContainer || copyBtn);

        let readBtn = parent.querySelector(".read-aloud-copilot-btn");
        if (!readBtn) {
          readBtn = doc.createElement("button");
          readBtn.type = "button";
          readBtn.className =
            "clickable-icon read-aloud-btn read-aloud-copilot-btn tw-inline-flex tw-items-center tw-justify-center tw-bg-transparent tw-text-faint tw-outline-none hover:tw-bg-transparent hover:tw-text-normal tw-px-1 tw-text-xs";
          readBtn.setAttribute("aria-label", "Read aloud");
          readBtn.setAttribute("data-tooltip-position", "top");
          readBtn.innerHTML = ICON_SPEAKER;

          readBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleCopilotReadAloud(readBtn);
          });

          copyBtn.insertAdjacentElement("afterend", readBtn);
        }

        readBtn.setAttribute("data-read-aloud-source", sourceId);
      }
    }
  }

  isCopilotAssistantCopyButton(copyBtn) {
    if (copyBtn.classList.contains("copy-code-button") || copyBtn.closest("pre, code")) {
      return false;
    }

    // Must belong to a Copilot leaf, chat container, or Copilot modal
    const inCopilot =
      copyBtn.closest('.workspace-leaf-content[data-type^="copilot-"]') ||
      copyBtn.closest(".copilot-chat-container") ||
      copyBtn.closest('[data-testid="chat-messages"]') ||
      copyBtn.closest(".tw-group\\/response") ||
      copyBtn.closest("[data-message-id]");

    // Inline Quick Command copy buttons use aria-label="Copy to clipboard" inside Copilot modals
    const isQuickCmdCopy =
      copyBtn.getAttribute("aria-label") === "Copy to clipboard" &&
      Boolean(copyBtn.closest(".tw-flex, .tw-relative"));

    if (!inCopilot && !isQuickCmdCopy) return false;

    // In Agent Chat, .tw-group/response is always an assistant response
    if (copyBtn.closest(".tw-group\\/response")) return true;

    // In Regular Chat, exclude user message bubbles (they lack .message-segment and use hover background)
    const msgIdEl = copyBtn.closest("[data-message-id]");
    if (msgIdEl) {
      if (msgIdEl.querySelector(".message-segment")) return true;
      const userBubble = msgIdEl.querySelector('[style*="background-modifier-hover"]');
      if (userBubble) return false;
      return Boolean(msgIdEl.querySelector(".message-content"));
    }

    return isQuickCmdCopy;
  }

  findCopilotMessageContainer(el) {
    return (
      el.closest(".tw-group\\/response") ||
      el.closest("[data-message-id]") ||
      el.closest(".tw-group\\/message") ||
      el.closest(".tw-flex.tw-flex-col")
    );
  }

  getOrAssignCopilotId(container) {
    if (!container) return `copilot:${++this.idCounter}`;
    const existingAttr = container.getAttribute("data-read-aloud-id");
    if (existingAttr) return existingAttr;
    const msgId = container.getAttribute("data-message-id");
    const assigned = msgId ? `copilot:${msgId}` : `copilot:${++this.idCounter}`;
    container.setAttribute("data-read-aloud-id", assigned);
    return assigned;
  }

  async toggleCopilotReadAloud(readBtn) {
    const sourceId = readBtn.getAttribute("data-read-aloud-source") || "copilot";
    if (this.isSessionActive("copilot", sourceId)) {
      this.stopPlayback();
      return;
    }

    const container = this.findCopilotMessageContainer(readBtn);
    const text = this.extractCopilotResponseText(container, readBtn);
    if (!text) {
      new Notice("No readable Copilot text found in this response.");
      return;
    }

    await this.playText({
      text,
      sourceType: "copilot",
      sourceId,
      isMarkdown: false,
    });
  }

  extractCopilotResponseText(container, triggerBtn) {
    if (!container) return "";

    // Collect rendered markdown prose elements, skipping reasoning & tool activity cards
    let candidates = [];

    if (container.matches(".tw-group\\/response") || container.querySelector(".tw-group\\/response")) {
      const root = container.matches(".tw-group\\/response")
        ? container
        : container.querySelector(".tw-group\\/response");
      candidates = Array.from(root.querySelectorAll(".markdown-rendered")).filter((el) => {
        if (el.closest("details, .tool-call-container, .error-block-container, [data-response-footer-actions]")) {
          return false;
        }
        const activityCard = el.closest(".tw-my-1");
        if (activityCard && activityCard.querySelector("[data-agent-activity-card-header]")) {
          return false;
        }
        return true;
      });
    }

    if (candidates.length === 0) {
      const msgContent = container.querySelector(".message-content");
      if (msgContent) {
        const segments = Array.from(msgContent.querySelectorAll(".message-segment.markdown-rendered"));
        candidates = segments.length > 0 ? segments : [msgContent];
      }
    }

    if (candidates.length === 0) {
      const mdBlocks = Array.from(container.querySelectorAll(".markdown-rendered"));
      candidates = mdBlocks.filter((el) => !el.closest("details, [data-response-footer-actions]"));
    }

    if (candidates.length === 0 && triggerBtn) {
      // Fallback for Quick Command modal
      const modalRoot = triggerBtn.closest(".tw-relative, .modal-content") || container;
      const mdBlocks = Array.from(modalRoot.querySelectorAll(".markdown-rendered, .tw-prose"));
      if (mdBlocks.length > 0) candidates = mdBlocks;
    }

    const parts = [];
    for (const node of candidates) {
      const clone = node.cloneNode(true);
      clone
        .querySelectorAll(
          "details, .tool-call-container, .error-block-container, .copy-code-button, .copilot-citation-group, .copilot-citation-ref, [data-response-footer-actions], [data-response-footer-leading], button, svg"
        )
        .forEach((n) => n.remove());

      if (this.settings.skipNonProseBlocks) {
        clone
          .querySelectorAll(
            'table, pre, .mermaid, .block-language-mermaid, .block-language-chart, .block-language-dataview, .block-language-dataviewjs, .charts-plugin-container, .excalidraw-svg, .math-block, mjx-container[display="true"], canvas, img, iframe'
          )
          .forEach((n) => n.remove());
      } else {
        clone.querySelectorAll("td, th").forEach((cell) => {
          cell.appendChild(clone.ownerDocument.createTextNode(", "));
        });
      }

      // Add explicit line breaks around block elements so textContent pauses properly
      clone.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, tr").forEach((blk) => {
        blk.appendChild(clone.ownerDocument.createTextNode("\n"));
      });

      const txt = (clone.textContent || "").trim();
      if (txt) parts.push(txt);
    }

    return parts.join("\n\n").trim();
  }

  // =========================================================================
  // 3. Selection Floating Action Pill
  // =========================================================================

  attachDocumentListeners(doc) {
    if (!doc || this.trackedDocs.has(doc)) return;
    this.trackedDocs.add(doc);

    const scheduleCheck = () => {
      if (!this.settings.showSelectionPill) {
        this.hideSelectionPill(doc);
        return;
      }
      if (this.selectionTimer) clearTimeout(this.selectionTimer);
      this.selectionTimer = setTimeout(() => this.updateSelectionPill(doc), 260);
    };

    this.registerDomEvent(doc, "mouseup", scheduleCheck);
    this.registerDomEvent(doc, "keyup", scheduleCheck);
    this.registerDomEvent(doc, "selectionchange", scheduleCheck);
    this.registerDomEvent(doc, "scroll", () => {
      this.hideSelectionPill(doc);
      if (this.activeSession) this.repaintCurrentWord(this.activeSession);
    }, true);
    this.registerDomEvent(doc.defaultView || window, "resize", () => {
      if (this.activeSession) this.repaintCurrentWord(this.activeSession);
    });
    this.registerDomEvent(doc, "keydown", (e) => {
      if (e.key === "Escape") {
        this.hideSelectionPill(doc);
      }
    });
    this.registerDomEvent(doc, "mousedown", (e) => {
      doc.querySelectorAll(".read-aloud-skip-btn").forEach((btn) => {
        const on = Boolean(this.settings.skipNonProseBlocks);
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
        btn.setAttribute(
          "aria-label",
          on
            ? "Skip tables, charts & code: ON (click to read all)"
            : "Skip tables, charts & code: OFF (click to skip)"
        );
        btn.innerHTML = on ? ICON_SKIP_ON : ICON_SKIP_OFF;
      });

      const pill = this.selectionPills.get(doc);
      if (pill && e.target !== pill && !pill.contains(e.target)) {
        // Hide immediately when starting a fresh click outside the pill
        this.hideSelectionPill(doc);
      }
    });
  }

  getOrCreateSelectionPill(doc) {
    let pill = this.selectionPills.get(doc);
    if (pill && pill.isConnected) return pill;

    pill = doc.createElement("button");
    pill.type = "button";
    pill.className = "read-aloud-selection-pill";
    pill.setAttribute("aria-label", "Read aloud selection");
    pill.setAttribute("data-tooltip-position", "top");
    pill.innerHTML = ICON_SPEAKER;

    pill.addEventListener("mousedown", (e) => {
      // Prevent collapsing the current selection before we read it
      e.preventDefault();
      e.stopPropagation();

      if (this.isSessionActive("selection", "selection-pill")) {
        this.stopPlayback();
        return;
      }

      const text = pill.dataset.selectedText || this.getAnySelectedText(doc);
      if (!text) {
        this.hideSelectionPill(doc);
        return;
      }

      this.playText({
        text,
        sourceType: "selection",
        sourceId: "selection-pill",
        isMarkdown: true,
      });
    });

    doc.body.appendChild(pill);
    this.selectionPills.set(doc, pill);
    return pill;
  }

  hideSelectionPill(doc) {
    const pill = this.selectionPills.get(doc);
    if (!pill) return;
    if (!this.isSessionActive("selection", "selection-pill")) {
      pill.classList.remove("is-visible");
      pill.style.display = "none";
    }
  }

  getAnySelectedText(doc) {
    const sel = doc.getSelection();
    const domText = sel && !sel.isCollapsed ? sel.toString().trim() : "";
    if (domText.length >= 2) return domText;

    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const edText = view?.editor?.getSelection()?.trim() || "";
    return edText.length >= 2 ? edText : "";
  }

  // Find the DOM range for the text being read from a selection, so words can be
  // highlighted even when the selection was made in the editor or via the palette.
  getSelectionRangeForText(text) {
    const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
    const target = norm(text).slice(0, 60);
    if (!target) return null;

    const validate = (range) => {
      try {
        if (!range || !range.startContainer || !range.startContainer.isConnected) return null;
        const rangeText = norm(range.toString());
        if (!rangeText) return null;
        if (rangeText.startsWith(target.slice(0, 40)) || target.startsWith(rangeText.slice(0, 40))) {
          return range;
        }
      } catch (_) {}
      return null;
    };

    try {
      const sel = document.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
        const current = validate(sel.getRangeAt(0));
        if (current) return current.cloneRange();
      }
    } catch (_) {}

    try {
      if (this.lastSelectionRange) {
        const remembered = validate(this.lastSelectionRange);
        if (remembered) return remembered.cloneRange();
      }
    } catch (_) {}

    return null;
  }

  updateSelectionPill(doc) {
    if (!this.settings.showSelectionPill || doc.querySelector(".read-aloud-selection-toolbar-btn")) {
      this.hideSelectionPill(doc);
      return;
    }

    const activeEl = doc.activeElement;
    if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")) {
      this.hideSelectionPill(doc);
      return;
    }

    const sel = doc.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      this.hideSelectionPill(doc);
      return;
    }

    const text = sel.toString().trim();
    if (text.length < 2 || !/[a-zA-Z0-9\u00C0-\u024F\u0900-\u097F]/.test(text)) {
      this.hideSelectionPill(doc);
      return;
    }

    // Only show inside Obsidian reading/editing views or Copilot chat views
    const anchorEl =
      sel.anchorNode?.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode;
    if (!anchorEl || typeof anchorEl.closest !== "function") {
      this.hideSelectionPill(doc);
      return;
    }

    const inReadableArea = anchorEl.closest(
      '.markdown-reading-view, .markdown-preview-view, .cm-editor, .workspace-leaf-content[data-type^="copilot-"], .copilot-chat-container, .markdown-rendered'
    );
    if (!inReadableArea || anchorEl.closest(".modal-container, .setting-item")) {
      this.hideSelectionPill(doc);
      return;
    }

    const range = sel.getRangeAt(0);
    try {
      this.lastSelectionRange = range.cloneRange();
    } catch (_) {}
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
    const rect = rects.length > 0 ? rects[0] : range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      this.hideSelectionPill(doc);
      return;
    }

    const win = doc.defaultView || window;
    const pill = this.getOrCreateSelectionPill(doc);
    pill.dataset.selectedText = text;

    const pillSize = 28;
    const rawLeft = rect.left + Math.min(rect.width / 2, 120) - pillSize / 2;
    const left = Math.max(8, Math.min(win.innerWidth - pillSize - 8, rawLeft));
    const top = rect.top > 46 ? rect.top - pillSize - 8 : Math.min(win.innerHeight - pillSize - 8, rect.bottom + 8);

    pill.style.display = "inline-flex";
    pill.style.left = `${Math.round(left)}px`;
    pill.style.top = `${Math.round(top)}px`;
    requestAnimationFrame(() => pill.classList.add("is-visible"));
    this.syncButtonStates();
  }

  // =========================================================================
  // 4. Button State Synchronization
  // =========================================================================

  isSessionActive(sourceType, sourceId) {
    return Boolean(
      this.activeSession &&
        this.activeSession.sourceType === sourceType &&
        this.activeSession.sourceId === sourceId
    );
  }

  syncButtonStates() {
    const active = this.activeSession;

    for (const doc of this.getAllDocuments()) {
      doc.querySelectorAll(".read-aloud-force-visible").forEach((el) => {
        el.classList.remove("read-aloud-force-visible");
      });

      doc.querySelectorAll(".read-aloud-btn").forEach((btn) => {
        const src = btn.getAttribute("data-read-aloud-source");
        const isMatch = Boolean(active && src && active.sourceId === src);

        btn.classList.toggle("is-loading", isMatch && active.state === "loading");
        btn.classList.toggle("is-playing", isMatch && active.state === "playing");

        if (isMatch) {
          btn.innerHTML = ICON_STOP;
          btn.setAttribute("aria-label", "Stop reading aloud");
          const footerWrapper = btn.closest(".tw-opacity-0, [class*='tw-opacity-0']");
          if (footerWrapper) footerWrapper.classList.add("read-aloud-force-visible");
        } else {
          btn.innerHTML = ICON_SPEAKER;
          btn.setAttribute(
            "aria-label",
            btn.classList.contains("read-aloud-doc-btn")
              ? "Read document aloud"
              : btn.classList.contains("read-aloud-selection-toolbar-btn")
              ? "Read aloud selection"
              : "Read aloud"
          );
        }
      });

      doc.querySelectorAll(".read-aloud-skip-btn").forEach((btn) => {
        const on = Boolean(this.settings.skipNonProseBlocks);
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
        btn.setAttribute(
          "aria-label",
          on
            ? "Skip tables, charts & code: ON (click to read all)"
            : "Skip tables, charts & code: OFF (click to skip)"
        );
        btn.innerHTML = on ? ICON_SKIP_ON : ICON_SKIP_OFF;
      });

      const pill = this.selectionPills.get(doc);
      if (pill) {
        const isSelMatch = Boolean(active && active.sourceType === "selection");
        pill.classList.toggle("is-loading", isSelMatch && active.state === "loading");
        pill.classList.toggle("is-playing", isSelMatch && active.state === "playing");
        pill.innerHTML = isSelMatch ? ICON_STOP : ICON_SPEAKER;
        pill.setAttribute("aria-label", isSelMatch ? "Stop reading aloud" : "Read aloud selection");
        if (!isSelMatch && !this.getAnySelectedText(doc)) {
          pill.classList.remove("is-visible");
          pill.style.display = "none";
        }
      }
    }
  }

  // =========================================================================
  // 5. Pipelined Local TTS Playback (Zero-Gap Prefetch Queue)
  // =========================================================================

  // =========================================================================
  // Line highlighting while reading
  // =========================================================================

  findSessionView(session) {
    if (!session || !session.sourceId) return null;
    try {
      const leaves = this.app.workspace.getLeavesOfType
        ? this.app.workspace.getLeavesOfType("markdown")
        : [];
      for (const leaf of leaves) {
        const view = leaf && leaf.view;
        if (view && this.getDocumentKey(view, leaf) === session.sourceId) return view;
      }
    } catch (_) {}
    try {
      const active = this.app.workspace.activeLeaf && this.app.workspace.activeLeaf.view;
      if (active && this.getDocumentKey(active, active.leaf) === session.sourceId) return active;
    } catch (_) {}
    return null;
  }

  ensureLineHighlightClass(session) {
    if (!session || !session.highlightedEl || !this.settings.highlightCurrentLine) return;
    const el = session.highlightedEl;
    try {
      if (el.isConnected && !el.classList.contains("read-aloud-highlight-line")) {
        el.classList.add("read-aloud-highlight-line");
      }
    } catch (_) {}
  }

  clearHighlight(session) {
    this.stopWordClock(session);
    if (session && session.lineGuard) {
      try {
        clearInterval(session.lineGuard);
      } catch (_) {}
      session.lineGuard = null;
    }
    if (!session) return;
    try {
      if (session.highlightedEl) {
        session.highlightedEl.classList.remove("read-aloud-highlight-line");
      }
    } catch (_) {}
    session.highlightedEl = null;
    session.highlightedLine = null;
    session.highlightView = null;
    session.consumedEl = null;
    session.consumedWords = 0;
  }

  // Kept for backwards compatibility (settings toggle, stopPlayback)
  clearLineHighlight(session) {
    this.clearHighlight(session);
  }

  // -------------------------------------------------------------------------
  // Word-level ("karaoke") highlighting
  // -------------------------------------------------------------------------

  normalizeWord(word) {
    return String(word || "")
      .toLowerCase()
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .replace(/[^\p{L}\p{N}]+$/u, "");
  }

  wordWeight(word) {
    const letters = String(word || "").replace(/[^\p{L}\p{N}]/gu, "").length;
    let weight = 1 + Math.max(1, letters) * 0.85;
    if (/[,;:]$/.test(word)) weight += 1.6;
    if (/[.!?]$/.test(word)) weight += 2.4;
    if (/[—–-]$/.test(word)) weight += 1.0;
    return weight;
  }

  buildWordTimeline(text) {
    const tokens = String(text || "").split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];

    // Symbol-only tokens (—, →, etc.) can't be matched to a highlightable word,
    // so fold their duration into the neighbouring word instead of showing a gap.
    const words = [];
    const weights = [];
    let carried = 0;
    for (const token of tokens) {
      const weight = this.wordWeight(token);
      if (!this.normalizeWord(token)) {
        if (words.length) weights[weights.length - 1] += weight;
        else carried += weight;
        continue;
      }
      words.push(token);
      weights.push(weight + carried);
      carried = 0;
    }
    if (carried && weights.length) weights[weights.length - 1] += carried;
    if (!words.length) return [];

    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    return words.map((word, i) => {
      const start = acc / total;
      acc += weights[i];
      return { word, start, end: acc / total };
    });
  }

  buildCharOffsets(text) {
    const offsets = [];
    const re = /\S+/g;
    let match;
    while ((match = re.exec(String(text || "")))) {
      if (!this.normalizeWord(match[0])) continue;
      offsets.push(match.index);
    }
    return offsets;
  }

  ensureWordOverlay(doc) {
    if (!this.wordOverlays) this.wordOverlays = new WeakMap();
    let overlay = this.wordOverlays.get(doc);
    if (overlay && overlay.isConnected) return overlay;
    overlay = doc.createElement("div");
    overlay.className = "read-aloud-word-overlay";
    doc.body.appendChild(overlay);
    this.wordOverlays.set(doc, overlay);
    return overlay;
  }

  collectDomWords(root, doc, clipRange = null) {
    const words = [];
    if (!root || !doc) return words;

    let walkRoot = root;
    if (clipRange && clipRange.commonAncestorContainer) {
      const container = clipRange.commonAncestorContainer;
      walkRoot = container.nodeType === 3 ? container.parentElement : container;
    }
    if (!walkRoot || !walkRoot.ownerDocument) return words;

    const walker = doc.createTreeWalker(walkRoot, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (
          parent.closest(
            ".read-aloud-word-overlay, .cm-widgetBuffer, .copy-code-button, script, style, .cm-foldPlaceholder"
          )
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        if (clipRange) {
          try {
            if (!clipRange.intersectsNode(node)) return NodeFilter.FILTER_REJECT;
          } catch (_) {
            return NodeFilter.FILTER_REJECT;
          }
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let node;
    while ((node = walker.nextNode())) {
      const value = node.nodeValue;
      const re = /[^\s]+/g;
      let match;
      while ((match = re.exec(value))) {
        let start = match.index;
        let end = match.index + match[0].length;
        if (clipRange) {
          if (node === clipRange.startContainer) start = Math.max(start, clipRange.startOffset);
          if (node === clipRange.endContainer) end = Math.min(end, clipRange.endOffset);
          if (end <= start) continue;
        }
        const norm = this.normalizeWord(value.slice(start, end));
        if (!norm) continue;
        words.push({ node, start, end, norm });
      }
    }
    return words;
  }

  alignSpokenWords(spokenWords, domWords, startIndex = 0, lookahead = 14) {
    const indices = [];
    let cursor = Math.max(0, startIndex | 0);
    for (const spoken of spokenWords) {
      const target = this.normalizeWord(spoken);
      let found = -1;
      if (target) {
        const limit = Math.min(domWords.length, cursor + lookahead);
        for (let i = cursor; i < limit; i++) {
          if (domWords[i].norm === target) {
            found = i;
            break;
          }
        }
        if (found < 0) {
          for (let i = cursor; i < limit; i++) {
            const norm = domWords[i].norm;
            if (!norm) continue;
            const near =
              (norm.startsWith(target) || target.startsWith(norm)) &&
              Math.abs(norm.length - target.length) <= 2;
            if (near) {
              found = i;
              break;
            }
          }
        }
      }
      indices.push(found);
      if (found >= 0) cursor = found + 1;
    }
    return { indices, cursor };
  }

  wordRangeAt(doc, word) {
    try {
      const range = doc.createRange();
      range.setStart(word.node, word.start);
      range.setEnd(word.node, word.end);
      return range;
    } catch (_) {
      return null;
    }
  }

  startWordHighlight(chunk, session, root, options = {}) {
    if (!this.settings.highlightCurrentWord || !chunk || !session || !root) return;
    const text = String(chunk.text || "");
    const timeline = this.buildWordTimeline(text);
    if (!timeline.length) return;

    const doc = root.ownerDocument || document;
    const clipRange = options.clipRange || null;
    const domWords = this.collectDomWords(root, doc, clipRange);
    if (!domWords.length) return;

    const sameTarget = session.consumedEl === root;
    const startIndex = sameTarget ? Math.min(session.consumedWords || 0, domWords.length) : 0;
    const { indices, cursor } = this.alignSpokenWords(
      timeline.map((t) => t.word),
      domWords,
      startIndex
    );

    session.consumedEl = root;
    session.consumedWords = cursor;

    const ranges = indices.map((idx) => (idx >= 0 ? this.wordRangeAt(doc, domWords[idx]) : null));
    if (!ranges.some(Boolean)) return;

    session.wordTimeline = timeline;
    session.wordRanges = ranges;
    session.wordCharOffsets = this.buildCharOffsets(text);
    session.wordIndex = -1;
    session.wordBoundarySeen = false;
    session.wordRoot = root;
    session.wordOverlayDoc = doc;
  }

  paintWordBoxes(session, range) {
    if (!session) return;
    const doc = session.wordOverlayDoc || document;
    const overlay = this.ensureWordOverlay(doc);
    const boxes = session.wordBoxes || (session.wordBoxes = []);

    let rects = [];
    if (range) {
      try {
        rects = Array.from(range.getClientRects());
      } catch (_) {
        rects = [];
      }
      rects = rects.filter((r) => r.width > 0 && r.height > 0);
    }

    for (let i = 0; i < rects.length; i++) {
      let box = boxes[i];
      if (!box) {
        box = doc.createElement("div");
        box.className = "read-aloud-word-hl";
        overlay.appendChild(box);
        boxes.push(box);
      }
      const rect = rects[i];
      box.style.left = `${Math.round(rect.left - 1)}px`;
      box.style.top = `${Math.round(rect.top)}px`;
      box.style.width = `${Math.round(rect.width + 2)}px`;
      box.style.height = `${Math.round(rect.height)}px`;
      box.style.display = "block";
    }
    for (let i = rects.length; i < boxes.length; i++) boxes[i].style.display = "none";
  }

  showWordIndex(session, index) {
    if (!session || !session.wordRanges) return;
    const range = session.wordRanges[index] || null;
    session.wordIndex = index;
    this.paintWordBoxes(session, range);
  }

  repaintCurrentWord(session) {
    if (!session || !session.wordRanges) return;
    if (session.wordIndex == null || session.wordIndex < 0) return;
    this.paintWordBoxes(session, session.wordRanges[session.wordIndex] || null);
  }

  stopWordClock(session) {
    if (!session) return;
    if (session.wordRaf) {
      try {
        cancelAnimationFrame(session.wordRaf);
      } catch (_) {}
      session.wordRaf = null;
    }
    if (session.wordBoxes) {
      for (const box of session.wordBoxes) box.style.display = "none";
    }
    session.wordTimeline = null;
    session.wordRanges = null;
    session.wordIndex = -1;
    session.wordBoundarySeen = false;
  }

  applyWordFraction(session, fraction) {
    const timeline = session.wordTimeline;
    if (!timeline || !timeline.length) return;
    this.ensureLineHighlightClass(session);
    let index = timeline.length - 1;
    for (let i = 0; i < timeline.length; i++) {
      if (fraction < timeline[i].end) {
        index = i;
        break;
      }
    }
    if (index === session.wordIndex) return;
    this.showWordIndex(session, index);
  }

  startAudioWordClock(session, audio) {
    if (!session || !session.wordTimeline) return;
    if (session.wordRaf) {
      try {
        cancelAnimationFrame(session.wordRaf);
      } catch (_) {}
    }
    const startedAt = performance.now();
    const wordCount = session.wordTimeline.length;
    const tick = () => {
      if (!session || session.cancelled || session.audioEl !== audio) return;
      let fraction = 0;
      const duration = Number(audio.duration);
      if (isFinite(duration) && duration > 0) {
        fraction = Math.max(0, Math.min(1, audio.currentTime / duration));
      } else {
        const rate = Math.max(0.5, Number(this.settings.speed) || 1);
        const estimateMs = Math.max(400, ((wordCount / 2.8) / rate) * 1000);
        fraction = Math.min(1, (performance.now() - startedAt) / estimateMs);
      }
      this.applyWordFraction(session, fraction);
      session.wordRaf = requestAnimationFrame(tick);
    };
    session.wordRaf = requestAnimationFrame(tick);
  }

  startEstimatedWordClock(session, rate = 1) {
    if (!session || !session.wordTimeline) return;
    if (session.wordRaf) {
      try {
        cancelAnimationFrame(session.wordRaf);
      } catch (_) {}
    }
    const startedAt = performance.now();
    const wordCount = session.wordTimeline.length;
    const estimateMs = Math.max(400, ((wordCount / 2.8) / Math.max(0.5, rate)) * 1000);
    const tick = () => {
      if (!session || session.cancelled || session.wordBoundarySeen) return;
      this.applyWordFraction(session, Math.min(1, (performance.now() - startedAt) / estimateMs));
      session.wordRaf = requestAnimationFrame(tick);
    };
    session.wordRaf = requestAnimationFrame(tick);
  }

  handleSpeechBoundary(session, text, event) {
    if (!session || session.cancelled || !session.wordRanges) return;
    const charIndex = event && typeof event.charIndex === "number" ? event.charIndex : -1;
    if (charIndex < 0) return;
    const offsets = session.wordCharOffsets || this.buildCharOffsets(text);
    if (!offsets || !offsets.length) return;

    let index = 0;
    for (let i = 0; i < offsets.length; i++) {
      if (offsets[i] <= charIndex) index = i;
      else break;
    }

    if (!session.wordBoundarySeen) {
      session.wordBoundarySeen = true;
      if (session.wordRaf) {
        try {
          cancelAnimationFrame(session.wordRaf);
        } catch (_) {}
        session.wordRaf = null;
      }
    }
    if (index === session.wordIndex) return;
    this.showWordIndex(session, index);
  }

  // -------------------------------------------------------------------------
  // Chunk -> DOM target resolution
  // -------------------------------------------------------------------------

  resolveDocumentTarget(view, chunk) {
    const norm = (s) =>
      String(s || "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase()
        .replace(/[.,;:!?]+$/, "");

    try {
      const editor = view.editor;
      const cmEditor = view.contentEl?.querySelector(".cm-editor");
      const cmVisible = Boolean(cmEditor && cmEditor.getBoundingClientRect().height > 0);
      if (editor && typeof editor.setCursor === "function" && cmVisible) {
        const line = Math.max(0, chunk.line);
        editor.setCursor({ line, ch: 0 });
        editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);

        let cmLine = null;
        try {
          const cm = editor.cm;
          if (cm && cm.state && cm.domAtPos) {
            const docLine = cm.state.doc.line(Math.min(line + 1, cm.state.doc.lines));
            const info = cm.domAtPos(docLine.from);
            let node = info && info.node;
            if (node && node.nodeType === 3) node = node.parentElement;
            cmLine = node && node.closest ? node.closest(".cm-line") : null;
          }
        } catch (_) {}
        if (!cmLine) {
          const cmLines = view.contentEl?.querySelectorAll(".cm-line");
          cmLine = cmLines && cmLines[Math.min(line, cmLines.length - 1)];
        }
        return { el: cmLine || null, isEditor: true, line };
      }

      const root =
        view.contentEl?.querySelector(".markdown-preview-view") ||
        view.contentEl?.querySelector(".markdown-rendered") ||
        view.contentEl;
      if (!root) return null;
      const blocks = Array.from(
        root.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th")
      ).filter((b) => norm(b.textContent).length > 0);
      if (!blocks.length) return null;

      const needle = norm(chunk.source || chunk.text);
      let el = null;
      for (const len of [60, 40, 25, 15]) {
        if (needle.length < len) continue;
        const prefix = needle.slice(0, len);
        el = blocks.find((b) => norm(b.textContent).includes(prefix));
        if (el) break;
      }
      if (!el && needle.length >= 8) {
        const words = new Set(needle.split(/\s+/).filter((w) => w.length > 3));
        let best = 0;
        let bestScore = 0;
        blocks.forEach((b, idx) => {
          let score = 0;
          for (const w of norm(b.textContent).split(/\s+/)) if (words.has(w)) score++;
          if (score > bestScore) {
            bestScore = score;
            best = idx;
          }
        });
        if (bestScore > 0) el = blocks[best];
      }
      if (!el) el = blocks[Math.min(chunk.line, blocks.length - 1)];
      return el ? { el, isEditor: false, line: chunk.line } : null;
    } catch (_) {
      return null;
    }
  }

  highlightSelectionChunk(chunk, session) {
    let range = session.selectionRange;
    try {
      if (!range || !range.startContainer || !range.startContainer.isConnected) range = null;
    } catch (_) {
      range = null;
    }
    if (!range) return;
    let root = range.commonAncestorContainer;
    if (!root) return;
    if (root.nodeType === 3) root = root.parentElement;
    if (!root) return;
    this.startWordHighlight(chunk, session, root, { clipRange: range });
  }

  updateLineHighlight(chunk, session) {
    if (!chunk || !session) return;
    this.stopWordClock(session);
    if (session.lineGuard) {
      try {
        clearInterval(session.lineGuard);
      } catch (_) {}
      session.lineGuard = null;
    }
    if (session.highlightedEl) {
      try {
        session.highlightedEl.classList.remove("read-aloud-highlight-line");
      } catch (_) {}
      session.highlightedEl = null;
    }

    const wantLine = Boolean(this.settings.highlightCurrentLine);
    const wantWord = Boolean(this.settings.highlightCurrentWord);
    if (!wantLine && !wantWord) return;

    if (chunk.line == null) {
      if (wantWord) this.highlightSelectionChunk(chunk, session);
      return;
    }

    const view = this.findSessionView(session);
    if (!view) return;
    session.highlightView = view;

    const target = this.resolveDocumentTarget(view, chunk);
    if (!target || !target.el) return;

    if (wantLine) {
      try {
        target.el.classList.add("read-aloud-highlight-line");
      } catch (_) {}
      session.highlightedEl = target.el;
      session.highlightedLine = target.line;
      // CodeMirror re-syncs its line DOM and can drop foreign classes; keep it applied.
      session.lineGuard = setInterval(() => this.ensureLineHighlightClass(session), 60);
    }
    if (!target.isEditor) {
      try {
        target.el.scrollIntoView({ block: "center", behavior: "smooth" });
      } catch (_) {}
    }
    if (wantWord) this.startWordHighlight(chunk, session, target.el);
  }

  // =========================================================================
  // One-click local setup (uv + model download)
  // =========================================================================

  getUvBin() {
    if (!nodeFs || !nodePath) return "uv";
    const home = process.env.HOME || "";
    const candidates = ["/usr/bin/uv", nodePath.join(home, ".local/bin/uv")];
    for (const p of candidates) {
      try {
        if (nodeFs.existsSync(p)) return p;
      } catch (_) {}
    }
    return "uv";
  }

  async oneClickSetup() {
    if (!childProcess || !nodeFs || !nodePath) {
      new Notice("One-click setup requires Obsidian Desktop.", 6000);
      return;
    }

    const scriptPath = this.getPluginScriptPath("tts-server.py");
    if (!scriptPath || !nodeFs.existsSync(scriptPath)) {
      new Notice("Missing tts-server.py — reinstall the plugin files first.", 7000);
      return;
    }

    for (const f of ["tts-server.py", "start-tts.sh"]) {
      try {
        const p = this.getPluginScriptPath(f);
        if (p && nodeFs.existsSync(p)) nodeFs.chmodSync(p, 0o755);
      } catch (_) {}
    }

    const uvBin = this.getUvBin();
    const hasUv = await new Promise((resolve) => {
      try {
        childProcess.execFile(uvBin, ["--version"], (err) => resolve(!err));
      } catch (_) {
        resolve(false);
      }
    });

    if (!hasUv) {
      new Notice("uv not found — installing it now...", 5000);
      const ok = await new Promise((resolve) => {
        try {
          const sh = childProcess.spawn(
            "sh",
            ["-c", "curl -LsSf https://astral.sh/uv/install.sh | sh"],
            { stdio: "ignore" }
          );
          sh.on("exit", (code) => resolve(code === 0));
          sh.on("error", () => resolve(false));
        } catch (_) {
          resolve(false);
        }
      });
      if (!ok) {
        new Notice("Could not install uv. See https://docs.astral.sh/uv/ then retry.", 8000);
        return;
      }
    }

    const backend = this.isLocalServerEngine() ? this.settings.engine : "phonon";
    const health = await this.getServerHealth();
    if (health && health.backend === backend) {
      new Notice(
        `Setup complete — ${backend} model "${
          health.model || "ready"
        }" is already downloaded and running.`,
        7000
      );
      return;
    }
    if (health) this.stopManagedServer();

    new Notice(
      `Downloading/verifying the ${backend} model — first run can take 1–2 minutes.`,
      7000
    );
    try {
      await this.ensureServerRunning({ silent: true, forceRestart: true });
      const info = await this.getServerHealth();
      if (info) {
        new Notice(
          `Setup complete — ${info.backend || backend} model "${
            info.model || "ready"
          }" is ready to use.`,
          8000
        );
      } else {
        new Notice("Setup finished but the server did not report ready. Check plugin settings.", 8000);
      }
    } catch (err) {
      new Notice(`Setup failed: ${err?.message || err}`, 8000);
    }
  }

  stopPlayback() {
    if (this.activeSession) {
      const s = this.activeSession;
      this.activeSession = null;
      s.cancelled = true;
      this.clearLineHighlight(s);
      try {
        s.abortController.abort();
      } catch (_) {}
      if (s.audioEl) {
        try {
          s.audioEl.pause();
          s.audioEl.src = "";
        } catch (_) {}
      }
      for (const url of s.objectUrls) {
        try {
          URL.revokeObjectURL(url);
        } catch (_) {}
      }
    }

    if (typeof window !== "undefined" && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }

    this.syncButtonStates();
  }

  isLocalServerEngine() {
    return (
      this.settings.engine === "phonon" ||
      this.settings.engine === "supertonic" ||
      this.settings.engine === "kokoro"
    );
  }

  getEndpointUrl() {
    return this.settings.ttsEndpoint || this.settings.kokoroEndpoint || DEFAULT_SETTINGS.ttsEndpoint;
  }

  getVoicesForEngine(engine = this.settings.engine) {
    if (engine === "phonon") return PHONON_VOICES;
    if (engine === "supertonic") return SUPERTONIC_VOICES;
    if (engine === "kokoro") return KOKORO_VOICES;
    return [];
  }

  async playText({ text, sourceType, sourceId, isMarkdown = true, range = null }) {
    this.stopPlayback();

    const cleaned = cleanTextForSpeech(text, {
      isMarkdown,
      skipNonProseBlocks: this.settings.skipNonProseBlocks,
    });
    const wantSourceLines =
      sourceType === "document" &&
      (this.settings.highlightCurrentLine || this.settings.highlightCurrentWord) &&
      Boolean(nodeFs);
    const chunks = wantSourceLines
      ? splitIntoSpeechChunksWithLines(text, {
          skipNonProseBlocks: this.settings.skipNonProseBlocks,
        })
      : splitIntoSpeechChunks(cleaned, 210).map((t) => ({ text: t, line: null }));
    if (chunks.length === 0) {
      new Notice("Nothing readable to say.");
      return;
    }

    const session = {
      id: ++this.sessionSeq,
      sourceType,
      sourceId,
      state: "loading",
      cancelled: false,
      abortController: new AbortController(),
      audioEl: null,
      objectUrls: new Set(),
      highlightedEl: null,
      highlightedLine: null,
      highlightView: null,
      wordBoxes: [],
      wordTimeline: null,
      wordRanges: null,
      wordCharOffsets: null,
      wordIndex: -1,
      wordRaf: null,
      wordBoundarySeen: false,
      wordOverlayDoc: null,
      consumedEl: null,
      consumedWords: 0,
      selectionRange: sourceType === "selection" ? range || this.getSelectionRangeForText(text) : null,
    };
    this.activeSession = session;
    this.syncButtonStates();

    try {
      if (this.isLocalServerEngine()) {
        await this.playWithLocalServerPipeline(chunks, session);
      } else {
        await this.playWithWebSpeech(chunks, session);
      }
    } catch (err) {
      if (session.cancelled || err?.name === "AbortError") return;

      // Attempt Web Speech fallback if configured and voices exist
      if (
        this.isLocalServerEngine() &&
        this.settings.autoFallbackToWebSpeech &&
        this.hasWebSpeechVoices()
      ) {
        new Notice("Local TTS server unavailable — falling back to system speech.");
        try {
          await this.playWithWebSpeech(chunks, session);
          return;
        } catch (_) {}
      }

      new Notice(
        `Read Aloud error: ${err?.message || err}. Open Read Aloud settings to check/start the local TTS server.`,
        6000
      );
    } finally {
      if (this.activeSession && this.activeSession.id === session.id) {
        this.stopPlayback();
      }
    }
  }

  async playWithLocalServerPipeline(chunks, session) {
    const health = await this.getServerHealth();
    if (!health) {
      if (this.settings.autoStartServer && childProcess) {
        new Notice(`Starting local ${this.settings.engine} TTS server...`, 3500);
        await this.ensureServerRunning({ silent: false });
      } else {
        throw new Error(`Cannot reach local TTS server at ${this.getEndpointUrl()}`);
      }
    } else if (
      this.serverProc &&
      health.backend &&
      health.backend !== this.settings.engine &&
      this.settings.autoStartServer &&
      childProcess
    ) {
      // Managed server is running a different backend; restart with the selected one
      this.stopManagedServer();
      await this.ensureServerRunning({ silent: false });
    }

    if (session.cancelled) return;

    const prefetchLimit = Math.max(1, Math.min(4, Number(this.settings.prefetchCount) || 2));
    const audioPromises = new Array(chunks.length);
    let currentPlayIndex = 0;
    let nextSynthIndex = 0;

    // Sequential synthesis worker (concurrency = 1 keeps 2-core CPUs fast without stuttering)
    const prefetchWorker = (async () => {
      while (!session.cancelled && nextSynthIndex < chunks.length) {
        if (nextSynthIndex - currentPlayIndex > prefetchLimit) {
          await new Promise((r) => setTimeout(r, 80));
          continue;
        }
        const idx = nextSynthIndex++;
        const p = this.synthesizeChunk(chunks[idx].text, session);
        audioPromises[idx] = p;
        try {
          await p;
        } catch (err) {
          if (!session.cancelled) throw err;
        }
      }
    })();

    prefetchWorker.catch(() => {});

    for (let i = 0; i < chunks.length; i++) {
      if (session.cancelled) break;
      currentPlayIndex = i;

      if (!audioPromises[i]) {
        audioPromises[i] = this.synthesizeChunk(chunks[i].text, session);
      }

      const objectUrl = await audioPromises[i];
      if (session.cancelled) break;

      if (session.state !== "playing") {
        session.state = "playing";
        this.syncButtonStates();
      }

      this.updateLineHighlight(chunks[i], session);
      await this.playAudioUrl(objectUrl, session, chunks[i]);
      session.objectUrls.delete(objectUrl);
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (_) {}
    }

    await prefetchWorker.catch((err) => {
      if (!session.cancelled) throw err;
    });
  }

  async synthesizeChunk(text, session) {
    const modelName =
      this.settings.engine === "phonon"
        ? this.settings.phononModel || "hf://gradium/phonon-31m-en"
        : this.settings.engine;

    const resp = await fetch(this.getEndpointUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelName,
        input: text,
        voice: this.settings.voice || DEFAULT_VOICE_BY_ENGINE[this.settings.engine] || "Zoey",
        speed: Number(this.settings.speed) || 1.0,
        response_format: "wav",
      }),
      signal: session.abortController.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => resp.statusText);
      throw new Error(`TTS HTTP ${resp.status}: ${errText.slice(0, 140)}`);
    }

    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    session.objectUrls.add(url);
    return url;
  }

  playAudioUrl(url, session, chunk = null) {
    return new Promise((resolve, reject) => {
      if (session.cancelled) {
        resolve();
        return;
      }
      const audio = new Audio(url);
      // Phonon produces natural 1.0x audio; apply client-side pitch-preserved playbackRate
      if (this.settings.engine === "phonon") {
        const rate = Math.max(0.7, Math.min(1.6, Number(this.settings.speed) || 1.0));
        audio.playbackRate = rate;
        audio.preservesPitch = true;
      }
      session.audioEl = audio;
      if (chunk) this.startAudioWordClock(session, audio);

      const cleanup = () => {
        audio.onended = null;
        audio.onerror = null;
        if (session.audioEl === audio) session.audioEl = null;
      };

      audio.onended = () => {
        this.paintWordBoxes(session, null);
        cleanup();
        resolve();
      };
      audio.onerror = () => {
        cleanup();
        if (session.cancelled) resolve();
        else reject(new Error("Audio playback failed"));
      };

      audio.play().catch((err) => {
        cleanup();
        if (session.cancelled) resolve();
        else reject(err);
      });
    });
  }

  hasWebSpeechVoices() {
    return (
      typeof window !== "undefined" &&
      Boolean(window.speechSynthesis) &&
      window.speechSynthesis.getVoices().length > 0
    );
  }

  async playWithWebSpeech(chunks, session) {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      throw new Error("Web Speech API is unavailable in this environment.");
    }

    const synth = window.speechSynthesis;
    synth.cancel();

    for (let i = 0; i < chunks.length; i++) {
      if (session.cancelled) break;
      const chunk = chunks[i];
      const spokenText = chunk.text || chunk;
      this.updateLineHighlight(chunk, session);
      await new Promise((resolve, reject) => {
        const utter = new SpeechSynthesisUtterance(spokenText);
        utter.rate = Math.max(0.5, Math.min(2.0, Number(this.settings.speed) || 1.0));
        utter.onstart = () => {
          if (!session.cancelled && session.state !== "playing") {
            session.state = "playing";
            this.syncButtonStates();
          }
          this.startEstimatedWordClock(session, utter.rate);
        };
        utter.onboundary = (ev) => this.handleSpeechBoundary(session, spokenText, ev);
        utter.onend = () => {
          this.paintWordBoxes(session, null);
          resolve();
        };
        utter.onerror = (ev) => {
          if (session.cancelled || ev.error === "interrupted" || ev.error === "canceled") resolve();
          else reject(new Error(ev.error || "Speech synthesis error"));
        };
        synth.speak(utter);
      });
    }
  }

  // =========================================================================
  // 6. Managed Companion Local TTS Server (uv + tts-server.py)
  // =========================================================================

  getHealthUrl() {
    try {
      const u = new URL(this.getEndpointUrl());
      return `${u.origin}/health`;
    } catch (_) {
      return "http://127.0.0.1:8880/health";
    }
  }

  getServerPort() {
    try {
      const u = new URL(this.getEndpointUrl());
      return u.port || (u.protocol === "https:" ? "443" : "80");
    } catch (_) {
      return "8880";
    }
  }

  async getServerHealth() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1200);
      const res = await fetch(this.getHealthUrl(), { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      return await res.json().catch(() => ({ status: "ok" }));
    } catch (_) {
      return null;
    }
  }

  getPluginScriptPath(filename = "tts-server.py") {
    if (!nodePath || !this.app.vault.adapter?.getBasePath) return null;
    const base = this.app.vault.adapter.getBasePath();
    return nodePath.join(base, this.manifest.dir, filename);
  }

  async ensureServerRunning({ silent = false, forceRestart = false } = {}) {
    if (forceRestart) {
      this.stopManagedServer();
    } else if (await this.getServerHealth()) {
      return true;
    }

    if (!childProcess || !nodeFs) {
      throw new Error("Auto-start requires desktop Node environment.");
    }
    if (this.serverStartingPromise) return this.serverStartingPromise;

    const scriptPath = this.getPluginScriptPath("tts-server.py");
    if (!scriptPath || !nodeFs.existsSync(scriptPath)) {
      throw new Error(`Missing tts-server.py at ${scriptPath}`);
    }

    const backend = this.isLocalServerEngine() ? this.settings.engine : "phonon";
    const port = this.getServerPort();
    const variant = this.settings.kokoroVariant || "int8";
    const phononModel = this.settings.phononModel || "hf://gradium/phonon-31m-en";

    const uvArgs = ["run"];
    if (backend === "phonon") {
      uvArgs.push("--with", "ptts>=0.8.5", "--with", "numpy>=1.26.0");
    } else if (backend === "supertonic") {
      uvArgs.push("--with", "supertonic>=1.3.1", "--with", "numpy>=1.26.0");
    } else {
      uvArgs.push("--python", "3.12", "--with", "kokoro-onnx>=0.4.9", "--with", "numpy>=1.26.0");
    }
    uvArgs.push(
      scriptPath,
      "--backend",
      backend,
      "--port",
      String(port),
      "--model",
      phononModel,
      "--variant",
      variant
    );

    this.serverStartingPromise = new Promise((resolve, reject) => {
      const home = process.env.HOME || "";
      const env = Object.assign({}, process.env, {
        PATH: `${home}/.local/bin:${process.env.PATH || ""}`,
        TTS_BACKEND: backend,
        TTS_PORT: String(port),
        TTS_MODEL: phononModel,
        KOKORO_VARIANT: variant,
      });

      const uvBin = this.getUvBin();
      const proc = childProcess.spawn(uvBin, uvArgs, {
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      this.serverProc = proc;

      let lastErr = "";
      proc.stderr.on("data", (d) => {
        lastErr = d.toString().trim();
      });

      proc.on("error", (err) => {
        if (this.serverProc === proc) this.serverProc = null;
        reject(new Error(`Failed to launch uv: ${err.message}`));
      });

      proc.on("exit", (code) => {
        if (this.serverProc === proc) this.serverProc = null;
        if (code !== 0 && code !== null) {
          reject(new Error(lastErr || `tts-server exited with code ${code}`));
        }
      });

      const deadline = Date.now() + 300000;
      const poll = async () => {
        if (!this.serverProc || this.serverProc !== proc) return;
        if (await this.getServerHealth()) {
          if (!silent) new Notice(`Local ${backend} TTS server is ready.`);
          resolve(true);
          return;
        }
        if (Date.now() > deadline) {
          reject(new Error(lastErr || `Timed out waiting for ${backend} server to start.`));
          return;
        }
        setTimeout(poll, 800);
      };
      setTimeout(poll, 500);
    }).finally(() => {
      this.serverStartingPromise = null;
    });

    return this.serverStartingPromise;
  }

  stopManagedServer() {
    if (this.serverProc) {
      try {
        this.serverProc.kill("SIGTERM");
      } catch (_) {}
      this.serverProc = null;
    }
  }
}

class ReadAloudSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Read Aloud Settings" });

    new Setting(containerEl)
      .setName("TTS Model / Engine")
      .setDesc(
        "Phonon 31M (Dec 2026, 64.5 MB, highest naturalness on CPU) is recommended for this system."
      )
      .addDropdown((dd) =>
        dd
          .addOption("phonon", "Phonon 31M — Latest & Most Natural (Recommended)")
          .addOption("supertonic", "Supertonic 3 — 44.1kHz Studio ONNX (31 Languages)")
          .addOption("kokoro", "Kokoro 82M — Classic ONNX")
          .addOption("webspeech", "System / Web Speech API")
          .setValue(this.plugin.settings.engine)
          .onChange(async (val) => {
            this.plugin.settings.engine = val;
            const voices = this.plugin.getVoicesForEngine(val);
            if (voices.length > 0 && !voices.some((v) => v.id === this.plugin.settings.voice)) {
              this.plugin.settings.voice = DEFAULT_VOICE_BY_ENGINE[val] || voices[0].id;
            }
            await this.plugin.saveSettings();
            this.display();
          })
      );

    const voices = this.plugin.getVoicesForEngine();
    if (voices.length > 0) {
      new Setting(containerEl)
        .setName("Voice")
        .setDesc(`Select a voice for ${this.plugin.settings.engine}.`)
        .addDropdown((dd) => {
          for (const v of voices) dd.addOption(v.id, v.label);
          dd.setValue(this.plugin.settings.voice).onChange(async (val) => {
            this.plugin.settings.voice = val;
            await this.plugin.saveSettings();
          });
        });
    }

    new Setting(containerEl)
      .setName("Speaking speed")
      .setDesc("Playback speed multiplier (1.0 is normal).")
      .addSlider((sl) =>
        sl
          .setLimits(0.7, 1.6, 0.05)
          .setValue(this.plugin.settings.speed)
          .setDynamicTooltip()
          .onChange(async (val) => {
            this.plugin.settings.speed = val;
            await this.plugin.saveSettings();
          })
      );

    if (this.plugin.settings.engine === "phonon") {
      new Setting(containerEl)
        .setName("Phonon Checkpoint")
        .setDesc(
          "phonon-31m-en (64.5 MB, Apache 2.0, zero setup) or phonon-40m-en (74.6 MB, 2117 Elo, requires HF_TOKEN)."
        )
        .addDropdown((dd) =>
          dd
            .addOption("hf://gradium/phonon-31m-en", "gradium/phonon-31m-en (64.5 MB, Apache 2.0)")
            .addOption(
              "hf://gradium/phonon-40m-en",
              "gradium/phonon-40m-en (74.6 MB, Highest Elo, needs HF_TOKEN)"
            )
            .setValue(this.plugin.settings.phononModel)
            .onChange(async (val) => {
              this.plugin.settings.phononModel = val;
              await this.plugin.saveSettings();
            })
        );
    }

    if (this.plugin.settings.engine === "kokoro") {
      new Setting(containerEl)
        .setName("Kokoro Model Variant")
        .setDesc(
          "int8 (~88 MB, ~250 MB RAM, VNNI-accelerated for i3-1115G4) or fp32 (~310 MB, ~550 MB RAM)."
        )
        .addDropdown((dd) =>
          dd
            .addOption("int8", "kokoro-v1.0.int8.onnx (Recommended for 8GB RAM / i3)")
            .addOption("fp32", "kokoro-v1.0.onnx (FP32 Full Precision)")
            .setValue(this.plugin.settings.kokoroVariant)
            .onChange(async (val) => {
              this.plugin.settings.kokoroVariant = val;
              await this.plugin.saveSettings();
            })
        );
    }

    new Setting(containerEl)
      .setName("Local TTS HTTP Endpoint")
      .setDesc("OpenAI-compatible /v1/audio/speech URL.")
      .addText((txt) =>
        txt
          .setPlaceholder("http://127.0.0.1:8880/v1/audio/speech")
          .setValue(this.plugin.getEndpointUrl())
          .onChange(async (val) => {
            this.plugin.settings.ttsEndpoint = val.trim() || DEFAULT_SETTINGS.ttsEndpoint;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Look-ahead prefetch chunks")
      .setDesc("Pre-synthesizes upcoming sentences while playing so speech never stutters.")
      .addSlider((sl) =>
        sl
          .setLimits(1, 4, 1)
          .setValue(this.plugin.settings.prefetchCount)
          .setDynamicTooltip()
          .onChange(async (val) => {
            this.plugin.settings.prefetchCount = val;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Skip tables, charts, and code blocks")
      .setDesc("When ON, skips tables, Mermaid/chart diagrams, display math, and code blocks.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.skipNonProseBlocks).onChange(async (val) => {
          this.plugin.settings.skipNonProseBlocks = val;
          await this.plugin.saveSettings();
          this.plugin.syncButtonStates();
        })
      );

    new Setting(containerEl)
      .setName("Show floating selection button")
      .setDesc("Show a minimalist Read Aloud icon near any selected text.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.showSelectionPill).onChange(async (val) => {
          this.plugin.settings.showSelectionPill = val;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Auto-start local TTS server")
      .setDesc("Automatically start the bundled local server via uv when reading aloud.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.autoStartServer).onChange(async (val) => {
          this.plugin.settings.autoStartServer = val;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Highlight line being read")
      .setDesc("Keeps the current line visible and highlighted while reading a note.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.highlightCurrentLine).onChange(async (val) => {
          this.plugin.settings.highlightCurrentLine = val;
          await this.plugin.saveSettings();
          if (!val && this.plugin.activeSession) {
            this.plugin.clearLineHighlight(this.plugin.activeSession);
          }
        })
      );

    new Setting(containerEl)
      .setName("Highlight the word being spoken")
      .setDesc("Highlights each word as it is read, in both live preview, reading mode and selections.")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.highlightCurrentWord).onChange(async (val) => {
          this.plugin.settings.highlightCurrentWord = val;
          await this.plugin.saveSettings();
          if (!val && this.plugin.activeSession) {
            this.plugin.stopWordClock(this.plugin.activeSession);
          }
        })
      );

    new Setting(containerEl)
      .setName("One-click local setup")
      .setDesc(
        "Installs uv if missing, makes the server scripts executable, and downloads the selected model. Internet needed on first run."
      )
      .addButton((btn) =>
        btn.setButtonText("Download model & set up").onClick(async () => {
          btn.setDisabled(true);
          btn.setButtonText("Setting up...");
          try {
            await this.plugin.oneClickSetup();
          } finally {
            btn.setDisabled(false);
            btn.setButtonText("Download model & set up");
          }
        })
      );

    const statusSetting = new Setting(containerEl)
      .setName("Local TTS Server Status")
      .setDesc("Check connection or start/test the bundled local TTS server.");

    const statusEl = statusSetting.descEl.createDiv({ cls: "read-aloud-status-row" });
    const updateStatus = async () => {
      const info = await this.plugin.getServerHealth();
      if (info) {
        statusEl.setText(`Connected (${info.backend || "local"}: ${info.model || "ready"}).`);
      } else {
        statusEl.setText("Not running yet.");
      }
      statusEl.classList.toggle("read-aloud-status-ok", Boolean(info));
      statusEl.classList.toggle("read-aloud-status-err", !info);
    };
    updateStatus();

    statusSetting
      .addButton((btn) =>
        btn.setButtonText("Start / Restart Server").onClick(async () => {
          btn.setDisabled(true);
          btn.setButtonText("Starting...");
          try {
            await this.plugin.ensureServerRunning({ silent: false, forceRestart: true });
          } catch (err) {
            new Notice(`Could not start server: ${err.message}`, 6000);
          } finally {
            btn.setDisabled(false);
            btn.setButtonText("Start / Restart Server");
            updateStatus();
          }
        })
      )
      .addButton((btn) =>
        btn.setButtonText("Test Voice").onClick(() => {
          this.plugin.playText({
            text: "Local read aloud is running smoothly with natural voice synthesis.",
            sourceType: "test",
            sourceId: "settings-test",
            isMarkdown: false,
          });
        })
      );
  }
}

module.exports = ReadAloudPlugin;
