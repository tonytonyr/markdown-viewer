import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import taskLists from "markdown-it-task-lists";
import texmath from "markdown-it-texmath";
import anchor from "markdown-it-anchor";
import katex from "katex";
import hljs from "highlight.js";

/** Slug used for heading IDs. Exported so navigation code (wikilink #heading
 *  targets, in-page anchors) produces identical slugs to the renderer. */
export function slugify(title: string): string {
  return encodeURIComponent(String(title).trim().toLowerCase().replace(/\s+/g, "-"));
}

/**
 * The single Markdown rendering module for the app.
 * All rendering logic lives here so the renderer is swappable.
 *
 * Pipeline: extract YAML frontmatter -> render as collapsible "Properties"
 *           -> markdown-it base + GFM -> footnote -> texmath(KaTeX)
 *           -> task lists -> highlight.js for fenced code
 *           -> Obsidian [[wikilinks]] rendered as navigable links
 *           -> Mermaid diagrams handled via a fence override (lazy render)
 */

const md: MarkdownIt = new MarkdownIt({
  html: false, // disable raw HTML for safety
  linkify: true,
  typographer: true,
  breaks: false,
  highlight(str: string, lang: string): string {
    // Mermaid: render lazily in the browser; emit a placeholder div.
    if (lang === "mermaid") {
      const encoded = encodeURIComponent(str);
      return `<div class="mermaid" data-mermaid="${encoded}">${escapeHtml(
        str
      )}</div>`;
    }
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="hljs"><code>${
          hljs.highlight(str, { language: lang }).value
        }</code></pre>`;
      } catch {
        // fall through
      }
    }
    return `<pre class="hljs"><code>${md.utils.escapeHtml(str)}</code></pre>`;
  },
});

md.use(footnote);
md.use(taskLists, { enabled: true, label: true });
md.use(anchor, { slugify });
md.use(texmath, {
  engine: katex,
  delimiters: "dollars",
  katexOptions: { throwOnError: false },
});

// Obsidian [[wikilinks]]: [[target]], [[target|alias]], [[target#heading]],
// [[target^block]]. Rendered as <a class="wikilink" data-target="file">.
md.inline.ruler.before("link", "wikilink", (state, silent) => {
  const tail = state.src.slice(state.pos, state.posMax);
  const m = /^\[\[([^\]]+)\]\]/.exec(tail);
  if (!m) return false;

  if (!silent) {
    const inner = m[1];
    const pipeIdx = inner.indexOf("|");
    const target = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim();
    const alias = pipeIdx >= 0 ? inner.slice(pipeIdx + 1).trim() : "";
    // file part is target without heading (#) or block (^) suffix
    const fileTarget = target.split("#")[0].split("^")[0].trim();
    const hashIdx = target.indexOf("#");
    const heading =
      hashIdx >= 0 ? target.slice(hashIdx + 1).split("^")[0].trim() : "";
    const display = alias || target;

    const open = state.push("wikilink_open", "a", 1);
    open.attrSet("class", "wikilink");
    open.attrSet("data-target", fileTarget);
    if (heading) open.attrSet("data-heading", heading);
    // href="#" prevents default navigation; we intercept clicks in the preview.
    open.attrSet("href", "#");
    const text = state.push("text", "", 0);
    text.content = display;
    state.push("wikilink_close", "a", -1);
  }
  state.pos += m[0].length;
  return true;
});

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface Frontmatter {
  yaml: string;
  body: string;
}

/** Extract leading YAML frontmatter delimited by `---` lines. */
function extractFrontmatter(src: string): Frontmatter {
  const m = /^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src);
  if (!m) return { yaml: "", body: src };
  return { yaml: m[1], body: src.slice(m[0].length) };
}

/** Parse simple `key: value` YAML lines into pairs (good-enough for Obsidian). */
function parseFrontmatter(yaml: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (const rawLine of yaml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    // strip surrounding quotes
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    // Obsidian array-ish: [a, b] -> "a, b"
    if (value.startsWith("[") && value.endsWith("]")) {
      value = value.slice(1, -1).split(",").map((s) => s.trim()).join(", ");
    }
    pairs.push([key, value]);
  }
  return pairs;
}

function renderFrontmatter(yaml: string): string {
  const pairs = parseFrontmatter(yaml);
  if (pairs.length === 0) return "";
  const rows = pairs
    .map(
      ([k, v]) =>
        `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`
    )
    .join("");
  return (
    `<details class="frontmatter">` +
    `<summary>Properties</summary>` +
    `<table class="frontmatter-table">${rows}</table>` +
    `</details>`
  );
}

/** Render markdown to HTML (frontmatter prepended as a collapsible block). */
export function renderMarkdown(src: string): string {
  const { yaml, body } = extractFrontmatter(src ?? "");
  let html = "";
  if (yaml) html += renderFrontmatter(yaml);
  html += md.render(body);
  return html;
}

/** Render plain text (non-markdown files) as a <pre> with escaped content. */
export function renderPlainText(src: string): string {
  const escaped = md.utils.escapeHtml(src ?? "");
  return `<pre class="plain-text">${escaped}</pre>`;
}

/**
 * After injecting rendered HTML into the DOM, find any `.mermaid` placeholders
 * and render them with the bundled Mermaid. Idempotent for a given container.
 */
let mermaidTheme: string | null = null;

export async function renderMermaid(container: HTMLElement): Promise<void> {
  const nodes = Array.from(
    container.querySelectorAll<HTMLElement>("div.mermaid[data-mermaid]")
  );
  if (nodes.length === 0) return;

  const mermaidMod = await import("mermaid");
  const mermaid = mermaidMod.default;

  // Theme is read from <html data-theme>; re-initialize whenever it changed
  // so diagrams follow light/dark toggles instead of the first-render theme.
  const theme =
    document.documentElement.getAttribute("data-theme") === "light"
      ? "default"
      : "dark";
  if (mermaidTheme !== theme) {
    mermaid.initialize({ startOnLoad: false, theme, securityLevel: "loose" });
    mermaidTheme = theme;
  }

  for (const node of nodes) {
    const code = decodeURIComponent(node.getAttribute("data-mermaid") ?? "");
    if (!code) continue;
    try {
      const id = "mmd-" + Math.random().toString(36).slice(2);
      const { svg } = await mermaid.render(id, code);
      const wrapper = document.createElement("div");
      wrapper.className = "mermaid-rendered";
      wrapper.innerHTML = svg;
      node.replaceWith(wrapper);
    } catch (err) {
      node.classList.add("mermaid-error");
      node.textContent = "Mermaid error: " + (err as Error).message;
      node.removeAttribute("data-mermaid");
    }
  }
}