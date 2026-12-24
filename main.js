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
const ICON_PAUSE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`;
const ICON_PLAY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`;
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

const CLOUD_TTS_VOICES = [
  { id: "coral", label: "Coral (Warm, Natural)" },
  { id: "alloy", label: "Alloy (Balanced, Neutral)" },
  { id: "ash", label: "Ash (Clear, Conversational)" },
  { id: "ballad", label: "Ballad (Smooth, Story)" },
  { id: "echo", label: "Echo (Crisp, Calm)" },
  { id: "fable", label: "Fable (Expressive)" },
  { id: "nova", label: "Nova (Bright, Clear)" },
  { id: "onyx", label: "Onyx (Deep, Steady)" },
  { id: "sage", label: "Sage (Calm, Study)" },
  { id: "shimmer", label: "Shimmer (Soft, Light)" },
  { id: "verse", label: "Verse (Expressive, Clear)" },
];

const DEFAULT_CLOUD_TTS_INSTRUCTIONS =
  "Read clearly and naturally at a steady study pace. Interpret tables, numbers, symbols, and abbreviations as natural spoken English. Never read markdown symbols like pipes, hashes, asterisks, or backticks aloud.";

const DEFAULT_CONTEXT_SYSTEM_PROMPT =
  "You are a speech scriptwriter preparing Markdown content for a text-to-speech voice. Rewrite the input into concise, natural spoken English. Never say markdown characters such as 'pipe', 'vertical bar', 'dash', 'asterisk', 'hash', or 'backtick'. For tables, smoothly explain the rows and relationships using column names in plain sentences. For code or formulas, give a brief plain-English summary unless exact terms matter. Preserve all facts and numbers accurately. Output ONLY the final words to be spoken, with no preamble, quotes, or markdown.";

const CONTEXT_PROVIDER_PRESETS = {
  ifm: {
    label: "IFM Cloud (K2-Horizon-375B-A23B — Free, Fast)",
    endpoint: "https://api.ifm.ai/v1/chat/completions",
    model: "IFM/K2-Horizon-375B-A23B",
    requiresKey: true,
  },
  ollama: {
    label: "Local Ollama (qwen3:1.7b — Recommended for 8GB RAM)",
    endpoint: "http://127.0.0.1:11434/v1/chat/completions",
    model: "qwen3:1.7b",
    requiresKey: false,
  },
  openai: {
    label: "OpenAI (gpt-4o-mini)",
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
    requiresKey: true,
  },
  gemini: {
    label: "Google Gemini (gemini-2.5-flash)",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    model: "gemini-2.5-flash",
    requiresKey: true,
  },
  groq: {
    label: "Groq (llama-3.1-8b-instant — Ultra-Fast)",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    model: "llama-3.1-8b-instant",
    requiresKey: true,
  },
  custom: {
    label: "Custom OpenAI-compatible Endpoint",
    endpoint: "",
    model: "",
    requiresKey: false,
  },
};

const DEFAULT_VOICE_BY_ENGINE = {
  phonon: "Zoey",
  supertonic: "F1",
  kokoro: "af_heart",
  cloud: "coral",
  webspeech: "",
};

const DEFAULT_SETTINGS = {
  engine: "phonon", // "phonon" | "supertonic" | "kokoro" | "cloud" | "webspeech"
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
  // Cloud TTS (OpenAI-compatible / realtime audio models like gpt-4o-mini-tts)
  cloudTtsEndpoint: "https://api.openai.com/v1/audio/speech",
  cloudTtsApiKey: "",
  cloudTtsModel: "gpt-4o-mini-tts",
  cloudTtsVoice: "coral",
  cloudTtsFormat: "mp3", // "mp3" | "wav"
  cloudTtsInstructions: DEFAULT_CLOUD_TTS_INSTRUCTIONS,
  // Context-aware reading (turns tables/structured blocks into natural speech)
  contextMode: "off", // "off" | "tables" | "full"
  contextProvider: "ollama", // "ollama" | "openai" | "gemini" | "groq" | "custom"
  contextEndpoint: "http://127.0.0.1:11434/v1/chat/completions",
  contextApiKey: "",
  contextModel: "qwen3:1.7b",
  contextSystemPrompt: DEFAULT_CONTEXT_SYSTEM_PROMPT,
  contextIncludeCodeAndMath: false,
};

function isTableSeparatorLine(line) {
  return /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/.test(line) && line.includes("-");
}

function splitTableRowCells(line) {
  let trimmed = String(line || "").trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((c) => c.trim());
}

/**
 * Deterministic fallback that turns a Markdown table into natural spoken sentences
 * without ever reading pipes, dashes, or alignment colons aloud.
 */
function formatMarkdownTableForSpeech(tableText) {
  const lines = String(tableText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return "";

  const headers = splitTableRowCells(lines[0]).map((h) =>
    cleanTextForSpeech(h, { isMarkdown: true, skipNonProseBlocks: false }).replace(/\.$/, "").trim()
  );
  let bodyStart = 1;
  if (isTableSeparatorLine(lines[1])) {
    bodyStart = 2;
  }
  const rows = lines.slice(bodyStart).filter((l) => l.includes("|") && !isTableSeparatorLine(l));
  if (rows.length === 0) {
    const hList = headers.filter(Boolean).join(", ");
    return hList ? `Table with columns: ${hList}.` : "";
  }

  const parts = [];
  const namedHeaders = headers.filter(Boolean);
  if (namedHeaders.length > 0) {
    parts.push(`Table comparing ${namedHeaders.join(", ")}.`);
  }

  for (const rowLine of rows) {
    const cells = splitTableRowCells(rowLine).map((c) =>
      cleanTextForSpeech(c, { isMarkdown: true, skipNonProseBlocks: false }).replace(/\.$/, "").trim()
    );
    const pairs = [];
    for (let c = 0; c < cells.length; c++) {
      const val = cells[c];
      if (!val || val === "-" || val === "—") continue;
      const col = headers[c];
      if (col && c === 0) {
        pairs.push(val);
      } else if (col) {
        pairs.push(`${col}: ${val}`);
      } else {
        pairs.push(val);
      }
    }
    if (pairs.length > 0) {
      parts.push(`${pairs.join(", ")}.`);
    }
  }
  return parts.join(" ");
}

function hashShortString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Convert common inline LaTeX formulas, conditional-probability pipes, and technical
 * operators/symbols into natural spoken English with zero latency.
 */
function normalizeInlineMathAndSymbols(text) {
  if (!text) return "";
  let s = String(text);

  // Convert Unicode superscripts BEFORE NFKC (so 𝑛² becomes "n squared" instead of "n2")
  s = s.replace(/²/g, " squared ");
  s = s.replace(/³/g, " cubed ");
  s = s.replace(/([a-zA-Z0-9\u{1D400}-\u{1D7FF}])ⁿ/gu, "$1 to the power of n");
  const supMap = { "⁰": "0", "¹": "1", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
  s = s.replace(/([⁰¹⁴⁵⁶⁷⁸⁹]+)/g, (_, digits) => {
    const plain = digits.split("").map((d) => supMap[d] || d).join("");
    return ` to the power of ${plain} `;
  });

  // Normalize Unicode mathematical italic/bold/script alphanumerics (e.g. 𝑂(𝑛) -> O(n))
  // so Kokoro/espeak-ng never misreads them as garbage like "euros".
  if (/[\u{1D400}-\u{1D7FF}]/u.test(s)) {
    s = s.replace(/[\u{1D400}-\u{1D7FF}]+/gu, (m) => m.normalize("NFKC"));
  }

  // Clean inline LaTeX $...$ (avoid matching currency like "$50 and $60")
  s = s.replace(/\$([^$\n]+?)\$/g, (match, expr) => {
    const trimmed = expr.trim();
    if (!trimmed) return match;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) return match;
    return ` ${latexToSpoken(trimmed)} `;
  });

  // Asymptotic complexity notation (Big-O, Theta, Omega)
  s = s.replace(/\bO\s*\(\s*([^)]+?)\s*\)/g, (_, inner) => `Big O of ${inner.trim()}`);
  s = s.replace(/[Θθ]\s*\(\s*([^)]+?)\s*\)/g, (_, inner) => `Theta of ${inner.trim()}`);
  s = s.replace(/Ω\s*\(\s*([^)]+?)\s*\)/g, (_, inner) => `Omega of ${inner.trim()}`);

  // Conditional probability P(A|B) -> P of A given B
  s = s.replace(/\b([PE])\s*\(\s*([^|)]+?)\s*\|\s*([^)]+?)\s*\)/g, "$1 of $2 given $3");
  // Logical / bitwise operators
  s = s.replace(/\|\|/g, " or ");
  s = s.replace(/&&/g, " and ");
  s = s.replace(/!==|!=/g, " not equal to ");
  s = s.replace(/===/g, " strictly equals ");
  s = s.replace(/==/g, " equals ");
  s = s.replace(/<=/g, " less than or equal to ");
  s = s.replace(/>=/g, " greater than or equal to ");
  s = s.replace(/=>/g, " implies ");
  s = s.replace(/->/g, " to ");
  s = s.replace(/<-/g, " from ");
  s = s.replace(/<->/g, " if and only if ");
  // Common Unicode math / logic symbols
  const symMap = [
    [/∑/g, " sum "],
    [/∫/g, " integral "],
    [/√/g, " square root of "],
    [/∞/g, " infinity "],
    [/≠/g, " not equal to "],
    [/≤/g, " less than or equal to "],
    [/≥/g, " greater than or equal to "],
    [/≈/g, " approximately "],
    [/±/g, " plus or minus "],
    [/×/g, " times "],
    [/÷/g, " divided by "],
    [/∈/g, " in "],
    [/∉/g, " not in "],
    [/∪/g, " union "],
    [/∩/g, " intersection "],
    [/⊆/g, " is a subset of "],
    [/⊂/g, " is a proper subset of "],
    [/∀/g, " for all "],
    [/∃/g, " there exists "],
    [/→/g, " to "],
    [/⇒/g, " implies "],
    [/⇔/g, " if and only if "],
    [/↔/g, " corresponds to "],
  ];
  for (const [re, rep] of symMap) s = s.replace(re, rep);

  return s;
}

function latexToSpoken(expr) {
  let e = String(expr || "").trim();
  // Common structural commands first
  e = e.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "$1 over $2");
  e = e.replace(/\\sqrt\s*\{([^{}]+)\}/g, "square root of $1");
  e = e.replace(/\\text\s*\{([^{}]+)\}/g, "$1");
  e = e.replace(/\\mathrm\s*\{([^{}]+)\}/g, "$1");
  e = e.replace(/\\mathbf\s*\{([^{}]+)\}/g, "$1");
  // Common LaTeX keywords
  const texMap = [
    [/\\sum\b/g, "sum"],
    [/\\prod\b/g, "product"],
    [/\\int\b/g, "integral"],
    [/\\infty\b/g, "infinity"],
    [/\\cdot\b|\\times\b/g, "times"],
    [/\\div\b/g, "divided by"],
    [/\\pm\b/g, "plus or minus"],
    [/\\leq?\b/g, "less than or equal to"],
    [/\\geq?\b/g, "greater than or equal to"],
    [/\\neq?\b/g, "not equal to"],
    [/\\approx\b/g, "approximately"],
    [/\\equiv\b/g, "equivalent to"],
    [/\\notin\b/g, "not in"],
    [/\\in\b/g, "in"],
    [/\\cup\b/g, "union"],
    [/\\cap\b/g, "intersection"],
    [/\\subseteq\b/g, "subset of"],
    [/\\subset\b/g, "proper subset of"],
    [/\\forall\b/g, "for all"],
    [/\\exists\b/g, "there exists"],
    [/\\to\b|\\rightarrow\b/g, "to"],
    [/\\Rightarrow\b|\\implies\b/g, "implies"],
    [/\\iff\b|\\Leftrightarrow\b/g, "if and only if"],
    [/\\mid\b/g, "given"],
    [/\\log\b/g, "log"],
    [/\\ln\b/g, "natural log"],
    [/\\sin\b/g, "sine"],
    [/\\cos\b/g, "cosine"],
    [/\\tan\b/g, "tangent"],
    [/\\alpha\b/g, "alpha"],
    [/\\beta\b/g, "beta"],
    [/\\gamma\b/g, "gamma"],
    [/\\delta\b/g, "delta"],
    [/\\theta\b/g, "theta"],
    [/\\lambda\b/g, "lambda"],
    [/\\mu\b/g, "mu"],
    [/\\sigma\b/g, "sigma"],
    [/\\pi\b/g, "pi"],
    [/\\Omega\b/g, "omega"],
    [/\\Theta\b/g, "theta"],
  ];
  for (const [re, rep] of texMap) e = e.replace(re, rep);
  // Exponents and subscripts
  e = e.replace(/\^2\b/g, " squared");
  e = e.replace(/\^3\b/g, " cubed");
  e = e.replace(/\^\{([^{}]+)\}/g, " to the power of $1");
  e = e.replace(/\^([a-zA-Z0-9]+)/g, " to the power of $1");
  e = e.replace(/_\{([^{}]+)\}/g, " sub $1");
  e = e.replace(/_([a-zA-Z0-9]+)/g, " sub $1");
  // Strip remaining backslashes / braces
  e = e.replace(/[{}]/g, " ").replace(/\\([a-zA-Z]+)/g, " $1 ");
  return e.replace(/\s+/g, " ").trim();
}

/**
 * Returns true when a prose line contains inline formulas, pipes (excluding Obsidian
 * [[note|alias]] wikilinks), or dense technical operators that benefit from context-aware rewriting.
 */
function hasComplexInlineMarkup(rawLine) {
  if (!rawLine) return false;
  // Strip Obsidian [[target|alias]] wikilinks before checking for pipes/symbols
  const s = String(rawLine).replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1");
  // Pipe outside wikilinks
  if (s.includes("|")) return true;
  // Inline LaTeX math $...$ (ignore simple currency like $50)
  if (/\$(?!\s*\d+(?:\.\d+)?\s*\$)[^$\n]*[\\^_=+\-*/<>()a-zA-Z][^$\n]*\$/.test(s)) {
    return true;
  }
  // Dense technical / math Unicode (including mathematical italic/bold letters like 𝑂(𝑛)) or multi-char operators
  if (/[\u{1D400}-\u{1D7FF}⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ∑∫√∞≠≤≥≈±×÷∈∉∪∩⊆⊂∀∃→⇒⇔↔ΘΩ]|=>|->|<-|&&|\|\||!=|<=|>=|::/u.test(s)) {
    return true;
  }
  return false;
}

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

    // Always strip raw HTML media embeds (iframe, video, audio, embed, object)
    text = text.replace(/<iframe\b[\s\S]*?<\/iframe>/gi, " ");
    text = text.replace(/<video\b[\s\S]*?<\/video>/gi, " ");
    text = text.replace(/<audio\b[\s\S]*?<\/audio>/gi, " ");
    text = text.replace(/<object\b[\s\S]*?<\/object>/gi, " ");
    text = text.replace(/<(?:iframe|video|audio|embed|source)\b[^>]*\/?>/gi, " ");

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
      // Skip video/audio/YouTube/Vimeo markdown embeds even when skipNonProseBlocks is off
      text = text.replace(
        /!\[([^\]]*)\]\(([^)]+)\)/g,
        (match, alt, url) =>
          /\.(?:mp4|webm|mov|mkv|avi|m4v|mp3|wav|ogg|m4a|flac)(?:[?#]|$)|youtube\.com|youtu\.be|vimeo\.com/i.test(
            url
          )
            ? ""
            : alt
      );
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
    // Table formatting (when skipNonProseBlocks is off) — avoid reading raw pipes
    text = text.replace(
      /^[ \t]*\|.*\|[ \t]*\n[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*(?:\n[ \t]*\|.*\|[ \t]*)*/gm,
      (tableBlock) => `\n${formatMarkdownTableForSpeech(tableBlock)}\n`
    );
    text = text.replace(/^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/gm, "");
    // Convert inline math, conditional probability pipes, and math/code operators before stripping stray pipes
    text = normalizeInlineMathAndSymbols(text);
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
  {
    skipNonProseBlocks = true,
    maxChars = 210,
    contextMode = "off",
    contextIncludeCodeAndMath = false,
  } = {}
) {
  if (!rawText) return [];
  const lines = String(rawText).replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inFrontmatter = false;

  const smartTables = contextMode === "tables";
  const wantStructured = smartTables && contextIncludeCodeAndMath;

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

    // Skip embedded HTML video/audio/iframe/object blocks (single-line or multi-line)
    const embedOpen = raw.match(/^\s*<(iframe|video|audio|object|embed)\b/i);
    if (embedOpen) {
      const tag = embedOpen[1].toLowerCase();
      if (tag !== "embed" && !new RegExp(`</${tag}>|\\/>\\s*$`, "i").test(raw)) {
        const closeRe = new RegExp(`</${tag}>`, "i");
        while (i + 1 < lines.length) {
          i++;
          if (closeRe.test(lines[i])) break;
        }
      }
      continue;
    }

    // Skip standalone Obsidian media/video/image embed lines when skipping non-prose blocks
    if (
      skipNonProseBlocks &&
      /^\s*(?:!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]+\))\s*$/.test(raw)
    ) {
      continue;
    }

    // Fenced code / diagram blocks
    if (/^\s*(```|~~~)/.test(raw)) {
      const startLine = i;
      const fenceLines = [raw];
      i++;
      while (i < lines.length && !/^\s*(```|~~~)/.test(lines[i])) {
        fenceLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) fenceLines.push(lines[i]);
      if (wantStructured) {
        const block = fenceLines.join("\n").trim();
        if (block) {
          out.push({
            text: "",
            line: startLine,
            source: block,
            rawBlock: block,
            blockKind: "code",
            needsContextRewrite: true,
          });
        }
      }
      continue;
    }

    // Display math blocks $$...$$
    if (/^\s*\$\$/.test(raw)) {
      const startLine = i;
      const mathLines = [raw];
      if (!/^\s*\$\$[\s\S]+\$\$\s*$/.test(raw)) {
        i++;
        while (i < lines.length) {
          mathLines.push(lines[i]);
          if (/\$\$\s*$/.test(lines[i])) break;
          i++;
        }
      }
      if (wantStructured) {
        const block = mathLines.join("\n").trim();
        if (block) {
          out.push({
            text: "",
            line: startLine,
            source: block,
            rawBlock: block,
            blockKind: "math",
            needsContextRewrite: true,
          });
        }
      }
      continue;
    }

    // Markdown tables (header + separator row + body rows)
    if (
      /^\s*\|.*\|\s*$/.test(raw) &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const startLine = i;
      const tableLines = [raw, lines[i + 1]];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }
      i--; // compensate for loop increment
      const tableBlock = tableLines.join("\n");
      if (smartTables) {
        out.push({
          text: formatMarkdownTableForSpeech(tableBlock),
          line: startLine,
          source: tableBlock,
          rawBlock: tableBlock,
          blockKind: "table",
          needsContextRewrite: true,
        });
      } else if (!skipNonProseBlocks) {
        const spokenTable = formatMarkdownTableForSpeech(tableBlock);
        for (const part of splitIntoSpeechChunks(spokenTable, maxChars)) {
          out.push({ text: part, line: startLine, source: spokenTable });
        }
      }
      continue;
    }

    if (skipNonProseBlocks && !smartTables && /^\s*\|/.test(raw)) continue;

    const cleaned = cleanTextForSpeech(raw, {
      isMarkdown: true,
      skipNonProseBlocks: false,
    }).trim();
    if (!cleaned) continue;

    if (smartTables && hasComplexInlineMarkup(raw)) {
      out.push({
        text: cleaned,
        line: i,
        source: cleaned,
        rawBlock: raw.trim(),
        blockKind: "inline",
        needsContextRewrite: true,
      });
    } else {
      for (const part of splitIntoSpeechChunks(cleaned, maxChars)) {
        out.push({ text: part, line: i, source: cleaned });
      }
    }
  }
  return out;
}

/**
 * Split raw Markdown/text into ordered prose and structured-block chunks for
 * non-document sources (e.g., Copilot replies or selections).
 */
/**
 * Convert contiguous tab-separated rows (from highlighted HTML tables in Reading Mode
 * or Copilot chat) into Markdown table syntax so both the context model and built-in
 * table reader handle them cleanly.
 */
function convertTabTablesToMarkdown(rawText) {
  const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes("\t")) {
      const start = i;
      while (i < lines.length && lines[i].includes("\t")) i++;
      const block = lines.slice(start, i);
      if (block.length >= 2) {
        const rows = block.map((l) => l.split("\t").map((c) => c.trim()));
        const colCount = Math.max(...rows.map((r) => r.length));
        if (colCount >= 2) {
          const padRow = (r) => {
            const cells = r.slice();
            while (cells.length < colCount) cells.push("");
            return `| ${cells.join(" | ")} |`;
          };
          out.push(padRow(rows[0]));
          out.push(`| ${Array(colCount).fill("---").join(" | ")} |`);
          for (let r = 1; r < rows.length; r++) out.push(padRow(rows[r]));
          i--;
          continue;
        }
      }
      for (const l of block) out.push(l);
      i--;
    } else {
      out.push(lines[i]);
    }
  }
  return out.join("\n");
}

function splitIntoSmartChunks(
  rawText,
  {
    isMarkdown = true,
    skipNonProseBlocks = true,
    maxChars = 210,
    contextMode = "off",
    contextIncludeCodeAndMath = false,
  } = {}
) {
  const normalized = isMarkdown ? convertTabTablesToMarkdown(rawText) : rawText;
  if (!isMarkdown || contextMode !== "tables") {
    const cleaned = cleanTextForSpeech(normalized, { isMarkdown, skipNonProseBlocks });
    return splitIntoSpeechChunks(cleaned, maxChars).map((t) => ({ text: t, line: null }));
  }
  return splitIntoSpeechChunksWithLines(normalized, {
    skipNonProseBlocks,
    maxChars,
    contextMode,
    contextIncludeCodeAndMath,
  }).map((c) => ({ ...c, line: null }));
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
    this.contextCache = new Map();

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

      // Remove any legacy skip-tables icon from the document header
      viewActions.querySelectorAll(".read-aloud-skip-btn").forEach((el) => el.remove());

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
      if (this.activeSession.state === "loading") {
        this.stopPlayback();
      } else {
        this.togglePause(this.activeSession);
      }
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
      if (this.activeSession.state === "loading") {
        this.stopPlayback();
      } else {
        this.togglePause(this.activeSession);
      }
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
      isMarkdown: true,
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
            'table, pre, .mermaid, .block-language-mermaid, .block-language-chart, .block-language-dataview, .block-language-dataviewjs, .charts-plugin-container, .excalidraw-svg, .math-block, mjx-container[display="true"], canvas, img, iframe, video, audio, embed, object'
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
        btn.classList.toggle("is-paused", isMatch && active.state === "paused");

        if (isMatch) {
          if (active.state === "paused") {
            btn.innerHTML = ICON_PLAY;
            btn.setAttribute("aria-label", "Resume reading aloud");
          } else if (active.state === "playing") {
            btn.innerHTML = ICON_PAUSE;
            btn.setAttribute("aria-label", "Pause reading aloud");
          } else {
            btn.innerHTML = ICON_STOP;
            btn.setAttribute("aria-label", "Cancel loading");
          }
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
        pill.classList.toggle("is-paused", isSelMatch && active.state === "paused");
        pill.innerHTML = isSelMatch
          ? active.state === "paused"
            ? ICON_PLAY
            : active.state === "playing"
            ? ICON_PAUSE
            : ICON_STOP
          : ICON_SPEAKER;
        pill.setAttribute(
          "aria-label",
          isSelMatch
            ? active.state === "paused"
              ? "Resume reading aloud"
              : active.state === "playing"
              ? "Pause reading aloud"
              : "Cancel loading"
            : "Read aloud selection"
        );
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
    if (wantWord && !chunk.isContextRewritten && !chunk.needsContextRewrite) {
      this.startWordHighlight(chunk, session, target.el);
    }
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

  togglePause(session = this.activeSession) {
    if (!session || session.cancelled) return;
    if (session.state === "paused") {
      session.state = "playing";
      if (session.audioEl) {
        try {
          session.audioEl.play().catch(() => {});
        } catch (_) {}
      } else if (typeof window !== "undefined" && window.speechSynthesis && window.speechSynthesis.paused) {
        try {
          window.speechSynthesis.resume();
        } catch (_) {}
      }
      if (Array.isArray(session._resumeWaiters)) {
        const waiters = session._resumeWaiters;
        session._resumeWaiters = [];
        for (const fn of waiters) fn();
      }
    } else if (session.state === "playing") {
      session.state = "paused";
      if (session.audioEl) {
        try {
          session.audioEl.pause();
        } catch (_) {}
      } else if (typeof window !== "undefined" && window.speechSynthesis && window.speechSynthesis.speaking) {
        try {
          window.speechSynthesis.pause();
        } catch (_) {}
      }
    }
    this.syncButtonStates();
  }

  waitIfPaused(session) {
    if (!session || session.cancelled || session.state !== "paused") {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      if (!Array.isArray(session._resumeWaiters)) session._resumeWaiters = [];
      session._resumeWaiters.push(resolve);
    });
  }

  stopPlayback() {
    if (this.activeSession) {
      const s = this.activeSession;
      this.activeSession = null;
      s.cancelled = true;
      if (Array.isArray(s._resumeWaiters)) {
        const waiters = s._resumeWaiters;
        s._resumeWaiters = [];
        for (const fn of waiters) fn();
      }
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

  isCloudTtsEngine() {
    return this.settings.engine === "cloud";
  }

  isHttpTtsEngine() {
    return this.isLocalServerEngine() || this.isCloudTtsEngine();
  }

  getEndpointUrl() {
    if (this.isCloudTtsEngine()) {
      return (this.settings.cloudTtsEndpoint || DEFAULT_SETTINGS.cloudTtsEndpoint).trim();
    }
    return this.settings.ttsEndpoint || this.settings.kokoroEndpoint || DEFAULT_SETTINGS.ttsEndpoint;
  }

  getVoicesForEngine(engine = this.settings.engine) {
    if (engine === "phonon") return PHONON_VOICES;
    if (engine === "supertonic") return SUPERTONIC_VOICES;
    if (engine === "kokoro") return KOKORO_VOICES;
    if (engine === "cloud") return CLOUD_TTS_VOICES;
    return [];
  }

  async rewriteWithContextModel(rawText, kind = "table", signal = null) {
    const endpoint = (this.settings.contextEndpoint || "").trim();
    const model = (this.settings.contextModel || "").trim();
    if (!endpoint || !model || !rawText) return "";

    const cacheKey = `${model}::${kind}::${hashShortString(rawText)}`;
    if (this.contextCache && this.contextCache.has(cacheKey)) {
      return this.contextCache.get(cacheKey);
    }

    const systemPrompt =
      (this.settings.contextSystemPrompt || "").trim() || DEFAULT_CONTEXT_SYSTEM_PROMPT;
    const isOllama = endpoint.includes("11434") || this.settings.contextProvider === "ollama";
    const isIfm = /api\.ifm\.ai/i.test(endpoint) || this.settings.contextProvider === "ifm";

    let userPrompt = "";
    if (kind === "table") {
      userPrompt = `Rewrite this Markdown table as natural spoken English so a listener understands every important value and relationship without hearing any pipes or dashes:\n\n${rawText}`;
    } else if (kind === "code") {
      userPrompt = `Give a brief, clear spoken-English summary of what this code or diagram block shows (do not read syntax symbols aloud):\n\n${rawText}`;
    } else if (kind === "math") {
      userPrompt = `Speak this mathematical expression naturally in plain English:\n\n${rawText}`;
    } else if (kind === "inline") {
      userPrompt = `Rewrite this paragraph/sentence into natural spoken English. Smoothly verbalize all formulas, LaTeX math, pipes (like conditional probability 'given' or shell pipes), and technical symbols while keeping the exact meaning. Do NOT say 'pipe', 'backslash', 'dollar', or raw Markdown:\n\n${rawText}`;
    } else {
      userPrompt = `Rewrite the following Markdown content into a natural spoken script. Skip non-essential formatting, frontmatter, and raw symbols, and explain any tables smoothly:\n\n${rawText}`;
    }

    // For Qwen3 / reasoning models on Ollama, /no_think disables slow thinking tags
    if (isOllama && /^qwen3/i.test(model)) {
      userPrompt = `/no_think\n${userPrompt}`;
    }

    const headers = { "Content-Type": "application/json" };
    const apiKey = (this.settings.contextApiKey || "").trim();
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const payload = {
      model,
      temperature: 0.1,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    };
    // Keep IFM K2-Horizon thinking off (0 reasoning tokens) for snappy ~0.7-1s replies
    if (isIfm) {
      payload.reasoning_effort = "low";
    }

    // Timeout after 6s so free-tier latency spikes fall back cleanly instead of stalling playback
    const reqCtrl = new AbortController();
    let timedOut = false;
    const onParentAbort = () => reqCtrl.abort();
    if (signal) {
      if (signal.aborted) reqCtrl.abort();
      else signal.addEventListener("abort", onParentAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      reqCtrl.abort();
    }, 6000);

    let resp;
    try {
      resp = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: reqCtrl.signal,
      });
    } catch (err) {
      if (timedOut) {
        throw new Error("Context model timed out (>6s)");
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onParentAbort);
    }

    if (!resp.ok) {
      const errText = await resp.text().catch(() => resp.statusText);
      throw new Error(`Context model HTTP ${resp.status}: ${errText.slice(0, 140)}`);
    }

    const data = await resp.json();
    let content = data?.choices?.[0]?.message?.content || "";
    // Strip any reasoning tags (<think>...</think>, <ifm|think>...</ifm|think>, or leaked prefixes ending in closing tag)
    content = String(content)
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/<ifm\|think>[\s\S]*?<\/ifm\|think>/gi, "")
      .replace(/^[\s\S]*?<\/ifm\|think>/gi, "")
      .replace(/^[\s\S]*?<\/think>/gi, "")
      .replace(/\|/g, ", ")
      .replace(/\s+/g, " ")
      .trim();

    if (content && this.contextCache) {
      if (this.contextCache.size > 120) {
        const firstKey = this.contextCache.keys().next().value;
        this.contextCache.delete(firstKey);
      }
      this.contextCache.set(cacheKey, content);
    }
    return content;
  }

  async resolveChunkText(chunk, session) {
    if (!chunk) return "";
    if (!chunk.needsContextRewrite || !chunk.rawBlock) {
      return chunk.text || "";
    }
    if (chunk._resolvedText !== undefined) {
      return chunk._resolvedText;
    }

    try {
      const rewritten = await this.rewriteWithContextModel(
        chunk.rawBlock,
        chunk.blockKind || "table",
        session?.abortController?.signal
      );
      if (rewritten) {
        chunk._resolvedText = rewritten;
        chunk.text = rewritten;
        chunk.isContextRewritten = true;
        return rewritten;
      }
    } catch (err) {
      if (session?.cancelled || err?.name === "AbortError") throw err;
      if (session && !session.contextErrorShown) {
        session.contextErrorShown = true;
        new Notice(
          `Context model unavailable (${err?.message || err}) — using built-in table reader.`,
          4500
        );
      }
    }

    if (chunk.blockKind === "code" && this.settings.skipNonProseBlocks) {
      chunk._resolvedText = "";
      chunk.text = "";
      return "";
    }

    const fallback =
      chunk.blockKind === "table"
        ? formatMarkdownTableForSpeech(chunk.rawBlock)
        : cleanTextForSpeech(chunk.rawBlock, { isMarkdown: true, skipNonProseBlocks: false });
    chunk._resolvedText = fallback;
    chunk.text = fallback;
    return fallback;
  }

  async playText({ text, sourceType, sourceId, isMarkdown = true, range = null }) {
    this.stopPlayback();

    const contextMode = this.settings.contextMode || "off";
    const wantSourceLines =
      sourceType === "document" &&
      (this.settings.highlightCurrentLine || this.settings.highlightCurrentWord) &&
      Boolean(nodeFs);

    let chunks = [];
    if (contextMode === "full") {
      // Defer full-note rewrite to the active session so the stop/loading UI appears immediately
      const fallbackCleaned = cleanTextForSpeech(text, {
        isMarkdown,
        skipNonProseBlocks: false,
      });
      if (!fallbackCleaned.trim()) {
        new Notice("Nothing readable to say.");
        return;
      }
      chunks = [
        {
          text: fallbackCleaned,
          line: wantSourceLines ? 0 : null,
          rawBlock: text,
          blockKind: "full",
          needsContextRewrite: true,
        },
      ];
    } else if (wantSourceLines) {
      chunks = splitIntoSpeechChunksWithLines(text, {
        skipNonProseBlocks: this.settings.skipNonProseBlocks,
        contextMode,
        contextIncludeCodeAndMath: this.settings.contextIncludeCodeAndMath,
      });
    } else {
      chunks = splitIntoSmartChunks(text, {
        isMarkdown,
        skipNonProseBlocks: this.settings.skipNonProseBlocks,
        contextMode,
        contextIncludeCodeAndMath: this.settings.contextIncludeCodeAndMath,
      });
    }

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
      contextErrorShown: false,
      selectionRange: sourceType === "selection" ? range || this.getSelectionRangeForText(text) : null,
    };
    this.activeSession = session;
    this.syncButtonStates();

    try {
      // In full-note context mode, rewrite the full text once and split into smooth speech chunks
      if (contextMode === "full" && chunks.length === 1 && chunks[0].needsContextRewrite) {
        const rewritten = await this.resolveChunkText(chunks[0], session);
        if (session.cancelled) return;
        const split = splitIntoSpeechChunks(rewritten, this.isCloudTtsEngine() ? 380 : 210);
        chunks = split.map((t) => ({ text: t, line: null }));
        if (chunks.length === 0) {
          new Notice("Nothing readable to say.");
          return;
        }
      }

      if (this.isHttpTtsEngine()) {
        await this.playWithLocalServerPipeline(chunks, session);
      } else {
        await this.playWithWebSpeech(chunks, session);
      }
    } catch (err) {
      if (session.cancelled || err?.name === "AbortError") return;

      // Attempt Web Speech fallback if configured and voices exist
      if (
        this.isHttpTtsEngine() &&
        this.settings.autoFallbackToWebSpeech &&
        this.hasWebSpeechVoices()
      ) {
        new Notice(
          this.isCloudTtsEngine()
            ? "Cloud TTS unavailable — falling back to system speech."
            : "Local TTS server unavailable — falling back to system speech."
        );
        try {
          await this.playWithWebSpeech(chunks, session);
          return;
        } catch (_) {}
      }

      new Notice(
        this.isCloudTtsEngine()
          ? `Cloud Read Aloud error: ${err?.message || err}. Check API key, model, and endpoint in settings.`
          : `Read Aloud error: ${err?.message || err}. Open Read Aloud settings to check/start the local TTS server.`,
        6000
      );
    } finally {
      if (this.activeSession && this.activeSession.id === session.id) {
        this.stopPlayback();
      }
    }
  }

  async playWithLocalServerPipeline(chunks, session) {
    if (this.isLocalServerEngine()) {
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
    }

    if (session.cancelled) return;

    const prefetchLimit = Math.max(1, Math.min(4, Number(this.settings.prefetchCount) || 2));
    const audioPromises = new Array(chunks.length);
    let currentPlayIndex = 0;
    let nextSynthIndex = 0;

    const maxChars = this.isCloudTtsEngine() ? 380 : 210;
    const synthChunkObject = async (chunk) => {
      const spokenText = await this.resolveChunkText(chunk, session);
      if (!spokenText || !spokenText.trim()) return [];
      // Re-split long rewritten blocks (tables/code/formulas) so local TTS (Kokoro/Phonon)
      // never exceeds its phoneme window, truncates, or drifts mid-sentence.
      const parts =
        spokenText.length > maxChars ? splitIntoSpeechChunks(spokenText, maxChars) : [spokenText];
      const urls = [];
      for (const part of parts) {
        if (session.cancelled) break;
        if (!part || !part.trim()) continue;
        urls.push(await this.synthesizeChunk(part, session));
      }
      return urls;
    };

    // Sequential synthesis worker (keeps CPU responsive & resolves context rewrites just-in-time)
    const prefetchWorker = (async () => {
      while (!session.cancelled && nextSynthIndex < chunks.length) {
        if (nextSynthIndex - currentPlayIndex > prefetchLimit) {
          await new Promise((r) => setTimeout(r, 80));
          continue;
        }
        const idx = nextSynthIndex++;
        const p = synthChunkObject(chunks[idx]);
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
      await this.waitIfPaused(session);
      if (session.cancelled) break;
      currentPlayIndex = i;

      if (!audioPromises[i]) {
        audioPromises[i] = synthChunkObject(chunks[i]);
      }

      const urls = await audioPromises[i];
      if (session.cancelled) break;
      if (!urls || urls.length === 0) continue;

      await this.waitIfPaused(session);
      if (session.cancelled) break;

      if (session.state !== "playing") {
        session.state = "playing";
        this.syncButtonStates();
      }

      this.updateLineHighlight(chunks[i], session);
      for (const objectUrl of urls) {
        if (session.cancelled) break;
        await this.waitIfPaused(session);
        if (session.cancelled) break;
        await this.playAudioUrl(objectUrl, session, chunks[i]);
        session.objectUrls.delete(objectUrl);
        try {
          URL.revokeObjectURL(objectUrl);
        } catch (_) {}
      }
    }

    await prefetchWorker.catch((err) => {
      if (!session.cancelled) throw err;
    });
  }

  async synthesizeChunk(text, session) {
    const isCloud = this.isCloudTtsEngine();
    const modelName = isCloud
      ? (this.settings.cloudTtsModel || "gpt-4o-mini-tts").trim()
      : this.settings.engine === "phonon"
        ? this.settings.phononModel || "hf://gradium/phonon-31m-en"
        : this.settings.engine;

    const voiceName = isCloud
      ? (this.settings.cloudTtsVoice || "coral").trim()
      : this.settings.voice || DEFAULT_VOICE_BY_ENGINE[this.settings.engine] || "Zoey";

    const responseFormat = isCloud ? this.settings.cloudTtsFormat || "mp3" : "wav";
    const headers = { "Content-Type": "application/json" };
    const body = {
      model: modelName,
      input: text,
      voice: voiceName,
      speed: Number(this.settings.speed) || 1.0,
      response_format: responseFormat,
    };

    if (isCloud) {
      const apiKey = (this.settings.cloudTtsApiKey || "").trim();
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      } else if (/api\.openai\.com/i.test(this.getEndpointUrl())) {
        throw new Error("Missing Cloud TTS API key in settings.");
      }
      const instructions = (this.settings.cloudTtsInstructions || "").trim();
      if (instructions && /gpt-4o|tts/i.test(modelName) && !/^tts-1/i.test(modelName)) {
        body.instructions = instructions;
      }
    }

    const resp = await fetch(this.getEndpointUrl(), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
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
      const spokenText = (await this.resolveChunkText(chunk, session)) || "";
      if (!spokenText.trim()) continue;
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
        "Use a local engine (Phonon/Supertonic/Kokoro), a Cloud OpenAI-compatible realtime voice model (e.g. gpt-4o-mini-tts), or system speech."
      )
      .addDropdown((dd) =>
        dd
          .addOption("phonon", "Phonon 31M — Latest & Most Natural (Local)")
          .addOption("supertonic", "Supertonic 3 — 44.1kHz Studio ONNX (Local, 31 Languages)")
          .addOption("kokoro", "Kokoro 82M — Classic ONNX (Local)")
          .addOption("cloud", "Cloud TTS — OpenAI / Realtime Compatible (gpt-4o-mini-tts)")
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

    if (this.plugin.settings.engine === "cloud") {
      containerEl.createEl("h3", { text: "Cloud TTS Settings" });

      new Setting(containerEl)
        .setName("Cloud TTS Endpoint")
        .setDesc("OpenAI-compatible /v1/audio/speech URL (OpenAI, custom proxy, Groq, etc.).")
        .addText((txt) =>
          txt
            .setPlaceholder("https://api.openai.com/v1/audio/speech")
            .setValue(this.plugin.settings.cloudTtsEndpoint || DEFAULT_SETTINGS.cloudTtsEndpoint)
            .onChange(async (val) => {
              this.plugin.settings.cloudTtsEndpoint =
                val.trim() || DEFAULT_SETTINGS.cloudTtsEndpoint;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Cloud TTS API Key")
        .setDesc("Stored locally in Obsidian plugin settings. Required for OpenAI cloud endpoints.")
        .addText((txt) => {
          txt.inputEl.type = "password";
          txt
            .setPlaceholder("sk-...")
            .setValue(this.plugin.settings.cloudTtsApiKey || "")
            .onChange(async (val) => {
              this.plugin.settings.cloudTtsApiKey = val.trim();
              await this.plugin.saveSettings();
            });
        });

      new Setting(containerEl)
        .setName("Cloud TTS Model")
        .setDesc("Example: gpt-4o-mini-tts (supports speaking instructions), tts-1, tts-1-hd.")
        .addText((txt) =>
          txt
            .setPlaceholder("gpt-4o-mini-tts")
            .setValue(this.plugin.settings.cloudTtsModel || DEFAULT_SETTINGS.cloudTtsModel)
            .onChange(async (val) => {
              this.plugin.settings.cloudTtsModel = val.trim() || DEFAULT_SETTINGS.cloudTtsModel;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Cloud Voice")
        .setDesc("Voice ID supported by your cloud provider (e.g. coral, nova, alloy, sage, onyx).")
        .addText((txt) =>
          txt
            .setPlaceholder("coral")
            .setValue(this.plugin.settings.cloudTtsVoice || DEFAULT_SETTINGS.cloudTtsVoice)
            .onChange(async (val) => {
              this.plugin.settings.cloudTtsVoice = val.trim() || DEFAULT_SETTINGS.cloudTtsVoice;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Audio Format")
        .setDesc("mp3 is smaller and faster over the network; wav is uncompressed.")
        .addDropdown((dd) =>
          dd
            .addOption("mp3", "mp3 (Recommended for cloud)")
            .addOption("wav", "wav")
            .setValue(this.plugin.settings.cloudTtsFormat || "mp3")
            .onChange(async (val) => {
              this.plugin.settings.cloudTtsFormat = val;
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Speaking Instructions")
        .setDesc(
          "Sent to instruction-aware models like gpt-4o-mini-tts to control tone, pacing, and how tables/symbols are spoken."
        )
        .addTextArea((ta) => {
          ta.inputEl.rows = 3;
          ta.inputEl.addClass("read-aloud-textarea");
          ta.setPlaceholder(DEFAULT_CLOUD_TTS_INSTRUCTIONS)
            .setValue(
              this.plugin.settings.cloudTtsInstructions ?? DEFAULT_CLOUD_TTS_INSTRUCTIONS
            )
            .onChange(async (val) => {
              this.plugin.settings.cloudTtsInstructions = val;
              await this.plugin.saveSettings();
            });
        });
    } else {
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

    const isLocal = this.plugin.isLocalServerEngine();
    const isCloud = this.plugin.isCloudTtsEngine();
    const isHttp = this.plugin.isHttpTtsEngine();
    const contextMode = this.plugin.settings.contextMode || "off";

    if (isLocal && this.plugin.settings.engine === "phonon") {
      new Setting(containerEl)
        .setName("Phonon Checkpoint")
        .setDesc(
          "phonon-31m-en (64.5 MB, Apache 2.0, zero setup) or phonon-40m-en (74.6 MB, highest Elo, requires HF_TOKEN)."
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

    if (isLocal && this.plugin.settings.engine === "kokoro") {
      new Setting(containerEl)
        .setName("Kokoro Model Variant")
        .setDesc(
          "int8 (~88 MB, ~250 MB RAM, recommended for 8GB RAM CPU-only laptops) or fp32 (~310 MB, ~550 MB RAM)."
        )
        .addDropdown((dd) =>
          dd
            .addOption("int8", "kokoro-v1.0.int8.onnx (Recommended for 8GB RAM)")
            .addOption("fp32", "kokoro-v1.0.onnx (FP32 Full Precision)")
            .setValue(this.plugin.settings.kokoroVariant)
            .onChange(async (val) => {
              this.plugin.settings.kokoroVariant = val;
              await this.plugin.saveSettings();
            })
        );
    }

    containerEl.createEl("h3", { text: "Context-Aware Reading (Tables, Formulas & Symbols)" });

    new Setting(containerEl)
      .setName("Context-Aware Mode")
      .setDesc(
        "Rewrites tables, formulas, pipes, and Unicode math into natural spoken English so the voice never says 'pipe' or misreads symbols."
      )
      .addDropdown((dd) =>
        dd
          .addOption("off", "Off (use built-in table & formula cleaner only)")
          .addOption("tables", "Smart: Tables, formulas & special symbols (Near-Realtime)")
          .addOption("full", "Full note / selection (Best with fast cloud models)")
          .setValue(contextMode)
          .onChange(async (val) => {
            this.plugin.settings.contextMode = val;
            await this.plugin.saveSettings();
            this.display();
          })
      );

    if (contextMode !== "off") {
      new Setting(containerEl)
        .setName("Context Model Provider")
        .setDesc("Pick a preset to auto-fill the endpoint and recommended model.")
        .addDropdown((dd) => {
          for (const [id, preset] of Object.entries(CONTEXT_PROVIDER_PRESETS)) {
            dd.addOption(id, preset.label);
          }
          dd.setValue(this.plugin.settings.contextProvider || "ollama").onChange(async (val) => {
            this.plugin.settings.contextProvider = val;
            const preset = CONTEXT_PROVIDER_PRESETS[val];
            if (preset && val !== "custom") {
              this.plugin.settings.contextEndpoint = preset.endpoint;
              this.plugin.settings.contextModel = preset.model;
            }
            await this.plugin.saveSettings();
            this.display();
          });
        });

      new Setting(containerEl)
        .setName("Context Model Endpoint")
        .setDesc("OpenAI-compatible /v1/chat/completions URL (works for IFM, Ollama, and cloud APIs).")
        .addText((txt) =>
          txt
            .setPlaceholder("https://api.ifm.ai/v1/chat/completions")
            .setValue(
              this.plugin.settings.contextEndpoint || DEFAULT_SETTINGS.contextEndpoint
            )
            .onChange(async (val) => {
              this.plugin.settings.contextEndpoint = val.trim();
              await this.plugin.saveSettings();
            })
        );

      const providerPreset = CONTEXT_PROVIDER_PRESETS[this.plugin.settings.contextProvider || "ollama"];
      if (!providerPreset || providerPreset.requiresKey || this.plugin.settings.contextProvider === "custom") {
        new Setting(containerEl)
          .setName("Context Model API Key")
          .setDesc("Leave blank for local Ollama. Stored locally in Obsidian plugin settings.")
          .addText((txt) => {
            txt.inputEl.type = "password";
            txt
              .setPlaceholder("sk-... / IFM-... / gsk_...")
              .setValue(this.plugin.settings.contextApiKey || "")
              .onChange(async (val) => {
                this.plugin.settings.contextApiKey = val.trim();
                await this.plugin.saveSettings();
              });
          });
      }

      new Setting(containerEl)
        .setName("Context Model Name")
        .setDesc("Fast picks: IFM/K2-Horizon-375B-A23B (auto reasoning_effort: low), llama-3.1-8b-instant, gemini-2.5-flash, or local qwen3:1.7b.")
        .addText((txt) =>
          txt
            .setPlaceholder("IFM/K2-Horizon-375B-A23B")
            .setValue(this.plugin.settings.contextModel || DEFAULT_SETTINGS.contextModel)
            .onChange(async (val) => {
              this.plugin.settings.contextModel = val.trim();
              await this.plugin.saveSettings();
            })
        );

      if (contextMode === "tables") {
        new Setting(containerEl)
          .setName("Summarize fenced code, diagrams & display math")
          .setDesc(
            "When ON, overrides skipping for code/mermaid/$$math$$ blocks and asks the context model for a spoken summary (may feel like paraphrasing on code blocks)."
          )
          .addToggle((tg) =>
            tg.setValue(Boolean(this.plugin.settings.contextIncludeCodeAndMath)).onChange(async (val) => {
              this.plugin.settings.contextIncludeCodeAndMath = val;
              await this.plugin.saveSettings();
            })
          );
      }

      new Setting(containerEl)
        .setName("Context System Prompt")
        .setDesc("Controls what to read, what to skip, and how tables/symbols are turned into speech.")
        .addTextArea((ta) => {
          ta.inputEl.rows = 4;
          ta.inputEl.addClass("read-aloud-textarea");
          ta.setPlaceholder(DEFAULT_CONTEXT_SYSTEM_PROMPT)
            .setValue(
              this.plugin.settings.contextSystemPrompt ?? DEFAULT_CONTEXT_SYSTEM_PROMPT
            )
            .onChange(async (val) => {
              this.plugin.settings.contextSystemPrompt = val;
              await this.plugin.saveSettings();
            });
        })
        .addExtraButton((btn) =>
          btn
            .setIcon("rotate-ccw")
            .setTooltip("Reset to default prompt")
            .onClick(async () => {
              this.plugin.settings.contextSystemPrompt = DEFAULT_CONTEXT_SYSTEM_PROMPT;
              await this.plugin.saveSettings();
              this.display();
            })
        );

      const testCtxSetting = new Setting(containerEl)
        .setName("Test Context Model")
        .setDesc("Runs a small sample Markdown table through your context model and shows the spoken result.");
      const testCtxOut = testCtxSetting.descEl.createDiv({ cls: "read-aloud-context-preview" });
      testCtxSetting.addButton((btn) =>
        btn.setButtonText("Test Table Rewrite").onClick(async () => {
          const sampleTable = [
            "| Protocol | Port | Encrypted |",
            "| :--- | :---: | :--- |",
            "| HTTP | 80 | No |",
            "| HTTPS | 443 | Yes (TLS) |",
          ].join("\n");
          btn.setDisabled(true);
          btn.setButtonText("Testing...");
          testCtxOut.setText("Calling context model...");
          testCtxOut.removeClass("read-aloud-status-ok", "read-aloud-status-err");
          try {
            const out = await this.plugin.rewriteWithContextModel(sampleTable, "table");
            testCtxOut.setText(out || "(Empty response)");
            testCtxOut.addClass("read-aloud-status-ok");
          } catch (err) {
            testCtxOut.setText(`Error: ${err?.message || err}`);
            testCtxOut.addClass("read-aloud-status-err");
          } finally {
            btn.setDisabled(false);
            btn.setButtonText("Test Table Rewrite");
          }
        })
      );
    }

    containerEl.createEl("h3", { text: "Playback & Highlighting" });

    if (isHttp) {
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
    }

    new Setting(containerEl)
      .setName(
        contextMode === "tables"
          ? "Skip code blocks, charts, and media embeds"
          : "Skip tables, charts, and code blocks"
      )
      .setDesc(
        contextMode === "tables"
          ? "Skips fenced code blocks, Mermaid/chart diagrams, display math, and media embeds. Tables are still read naturally by Context-Aware Mode."
          : "When ON, skips tables, Mermaid/chart diagrams, display math, media embeds, and code blocks."
      )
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
      .setDesc("Highlights each word as it is read (skipped on LLM-rewritten blocks to avoid drift).")
      .addToggle((tg) =>
        tg.setValue(this.plugin.settings.highlightCurrentWord).onChange(async (val) => {
          this.plugin.settings.highlightCurrentWord = val;
          await this.plugin.saveSettings();
          if (!val && this.plugin.activeSession) {
            this.plugin.stopWordClock(this.plugin.activeSession);
          }
        })
      );

    if (isHttp) {
      new Setting(containerEl)
        .setName("Fall back to system voice on error")
        .setDesc("If the local or cloud TTS engine is unreachable, automatically fall back to Web Speech.")
        .addToggle((tg) =>
          tg.setValue(Boolean(this.plugin.settings.autoFallbackToWebSpeech)).onChange(async (val) => {
            this.plugin.settings.autoFallbackToWebSpeech = val;
            await this.plugin.saveSettings();
          })
        );
    }

    new Setting(containerEl)
      .setName("Test Voice")
      .setDesc(`Play a short sample sentence using ${isCloud ? "Cloud TTS" : this.plugin.settings.engine}.`)
      .addButton((btn) =>
        btn.setButtonText("Test Voice").onClick(() => {
          this.plugin.playText({
            text: "Read aloud is running smoothly with natural voice synthesis.",
            sourceType: "test",
            sourceId: "settings-test",
            isMarkdown: false,
          });
        })
      );

    if (isLocal) {
      containerEl.createEl("h3", { text: "Local TTS Server" });

      new Setting(containerEl)
        .setName("Local TTS HTTP Endpoint")
        .setDesc("OpenAI-compatible /v1/audio/speech URL for your local TTS server.")
        .addText((txt) =>
          txt
            .setPlaceholder("http://127.0.0.1:8880/v1/audio/speech")
            .setValue(this.plugin.settings.ttsEndpoint || DEFAULT_SETTINGS.ttsEndpoint)
            .onChange(async (val) => {
              this.plugin.settings.ttsEndpoint = val.trim() || DEFAULT_SETTINGS.ttsEndpoint;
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
        .setDesc("Check connection or start/restart the bundled local TTS server.");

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

      statusSetting.addButton((btn) =>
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
      );
    }
  }
}

module.exports = ReadAloudPlugin;
