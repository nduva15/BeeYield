/**
 * Ensures BeeYield favicon & webmanifest link tags are present in document.head
 * across every SPA route, deep link, dashboard, and auth callback page.
 */

interface LinkSpec {
  selector: string;
  attrs: Record<string, string>;
}

const FAVICON_LINKS: LinkSpec[] = [
  {
    selector: 'link[rel="icon"][href="/favicon.ico"]',
    attrs: { rel: "icon", href: "/favicon.ico", sizes: "any" },
  },
  {
    selector: 'link[rel="icon"][type="image/svg+xml"]',
    attrs: { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
  },
  {
    selector: 'link[rel="icon"][sizes="48x48"]',
    attrs: { rel: "icon", type: "image/png", sizes: "48x48", href: "/favicon-48x48.png" },
  },
  {
    selector: 'link[rel="icon"][sizes="32x32"]',
    attrs: { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
  },
  {
    selector: 'link[rel="icon"][sizes="16x16"]',
    attrs: { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
  },
  {
    selector: 'link[rel="icon"][sizes="192x192"]',
    attrs: { rel: "icon", type: "image/png", sizes: "192x192", href: "/favicon-192.png" },
  },
  {
    selector: 'link[rel="icon"][sizes="512x512"]',
    attrs: { rel: "icon", type: "image/png", sizes: "512x512", href: "/favicon-512.png" },
  },
  {
    selector: 'link[rel="apple-touch-icon"]',
    attrs: { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
  },
  {
    selector: 'link[rel="shortcut icon"]',
    attrs: { rel: "shortcut icon", href: "/favicon.ico" },
  },
  {
    selector: 'link[rel="manifest"]',
    attrs: { rel: "manifest", href: "/site.webmanifest" },
  },
];

export function ensureFavicons(): void {
  if (typeof document === "undefined" || !document.head) return;

  for (const { selector, attrs } of FAVICON_LINKS) {
    let el = document.head.querySelector(selector) as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement("link");
      document.head.appendChild(el);
    }
    for (const [k, v] of Object.entries(attrs)) {
      if (el.getAttribute(k) !== v) {
        el.setAttribute(k, v);
      }
    }
  }
}
