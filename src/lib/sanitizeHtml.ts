/**
 * Sanitizes HTML strings before rendering via dangerouslySetInnerHTML.
 * Uses DOMParser in browser environments and a regex/tag fallback in SSR/non-DOM environments.
 */

const DANGEROUS_ELEMENTS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "form",
  "style",
  "link",
  "meta",
  "base",
  "svg",
  "math",
  "noscript",
  "template",
]);

const URL_ATTRIBUTES = new Set(["href", "src", "action", "formaction"]);

function normalizeForSchemeCheck(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 32) {
      out += value[i];
    }
  }
  return out.toLowerCase();
}

function isDangerousUrl(value: string): boolean {
  const normalized = normalizeForSchemeCheck(value);
  return (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("vbscript:") ||
    normalized.startsWith("data:text/html")
  );
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function sanitizeHtmlFallback(html: string): string {
  let sanitized = html;

  // Iteratively remove paired dangerous tags and their contents to prevent nested reconstruction
  const pairedTagPattern =
    /<(script|iframe|object|embed|style|form|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
  let prev: string;
  do {
    prev = sanitized;
    sanitized = sanitized.replace(pairedTagPattern, "");
  } while (sanitized !== prev);

  // Remove any remaining unclosed or self-closing dangerous tags
  sanitized = sanitized.replace(
    /<\/?(script|iframe|object|embed|form|style|link|meta|base|svg|math|noscript|template)\b[^>]*\/?>/gi,
    "",
  );

  // Strip on* event handlers, srcdoc, style, and dangerous URIs inside tag attributes
  sanitized = sanitized.replace(/<[^>]+>/g, (tag) =>
    tag
      .replace(/([\s/])(?:on[a-z0-9_-]*|srcdoc|style)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>/]*)/gi, "$1")
      .replace(
        /([\s/])(?:href|src|action|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>/]*))/gi,
        (attrMatch, prefix, dq, sq, uq) => {
          const rawVal = dq ?? sq ?? uq ?? "";
          return isDangerousUrl(decodeBasicEntities(rawVal)) ? prefix : attrMatch;
        },
      ),
  );

  // Neutralize any remaining dangerous URI schemes
  sanitized = sanitized.replace(/(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/gi, "");

  return sanitized;
}

function sanitizeElementTree(root: ParentNode): void {
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType !== 1) {
      continue;
    }

    const el = child as Element;
    const tag = el.tagName.toLowerCase();

    if (DANGEROUS_ELEMENTS.has(tag)) {
      el.remove();
      continue;
    }

    for (const attr of Array.from(el.attributes)) {
      const attrName = attr.name.toLowerCase();
      if (attrName.startsWith("on") || attrName === "srcdoc" || attrName === "style") {
        el.removeAttribute(attr.name);
        continue;
      }
      if (URL_ATTRIBUTES.has(attrName) && isDangerousUrl(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }

    if (tag === "a" && (el.getAttribute("target") || "").trim().toLowerCase() === "_blank") {
      el.setAttribute("rel", "noopener noreferrer");
    }

    sanitizeElementTree(el);
  }
}

export function sanitizeHtml(html: string): string {
  if (!html || typeof html !== "string") return "";

  if (typeof window !== "undefined" && typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      if (!doc.body) return "";
      sanitizeElementTree(doc.body);
      return doc.body.innerHTML;
    } catch {
      return sanitizeHtmlFallback(html);
    }
  }

  return sanitizeHtmlFallback(html);
}

/**
 * Escapes untrusted text before interpolation into HTML templates.
 */
export function escapeHtml(text: unknown): string {
  if (text == null) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
