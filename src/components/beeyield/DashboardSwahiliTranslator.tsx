import React, { useEffect, useRef } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { translateToSwahili } from "@/lib/swahiliDictionary";

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA"]);
const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"] as const;

const PORTAL_SELECTOR = [
  "[data-radix-popper-content-wrapper]",
  "[data-radix-portal]",
  "[role='dialog']",
  "[role='alertdialog']",
  "[role='menu']",
  "[role='listbox']",
  "[role='tooltip']",
  "[data-sonner-toaster]",
  "[data-sonner-toast]",
  ".leaflet-popup",
  ".leaflet-tooltip",
  ".recharts-tooltip-wrapper",
].join(", ");

/**
 * React-safe live Kamusi ya Kiswahili Sanifu translator for the entire BeeYield Dashboard.
 * Preserves React fiber structure by updating only leaf text nodeValue and
 * placeholder/title/aria-label attributes, keeping exact English originals
 * in WeakMaps so switching back to EN is instantaneous and lossless.
 *
 * Covers the main dashboard subtree, Radix dropdown/dialog/tooltip portals,
 * Sonner toast notifications, Recharts tooltips, Leaflet map popups, and
 * dynamically mutated attributes.
 */
export const DashboardSwahiliTranslator: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { language } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const originalTextMap = useRef<WeakMap<Text, string>>(new WeakMap());
  const originalAttrMap = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const lastWrittenTextMap = useRef<WeakMap<Text, string>>(new WeakMap());
  const lastWrittenAttrMap = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const isSwahili = language === "SW";
    document.documentElement.lang = isSwahili ? "sw" : "en";

    const shouldSkipElement = (el: Element | null): boolean => {
      let cur: Element | null = el;
      while (cur) {
        if (SKIP_TAGS.has(cur.tagName) || cur.hasAttribute("data-no-translate")) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const processTextNode = (node: Text, toSwahili: boolean) => {
      if (shouldSkipElement(node.parentElement)) return;
      const current = node.nodeValue ?? "";
      if (!current.trim()) return;

      if (toSwahili) {
        const lastWritten = lastWrittenTextMap.current.get(node);
        // If React updated this text node to new English text, refresh its stored original
        if (lastWritten !== undefined && current !== lastWritten) {
          originalTextMap.current.set(node, current);
        }
        const storedOriginal = originalTextMap.current.get(node);
        const sourceText = storedOriginal ?? current;
        if (storedOriginal === undefined) {
          originalTextMap.current.set(node, current);
        }
        const translated = translateToSwahili(sourceText);
        if (translated !== current) {
          lastWrittenTextMap.current.set(node, translated);
          node.nodeValue = translated;
        } else {
          lastWrittenTextMap.current.set(node, current);
        }
      } else {
        const original = originalTextMap.current.get(node);
        if (original !== undefined && original !== current) {
          node.nodeValue = original;
        }
        lastWrittenTextMap.current.delete(node);
      }
    };

    const processElementAttrs = (el: Element, toSwahili: boolean) => {
      if (shouldSkipElement(el)) return;
      for (const attr of TRANSLATABLE_ATTRS) {
        const val = el.getAttribute(attr);
        if (!val) continue;
        let saved = originalAttrMap.current.get(el);
        let written = lastWrittenAttrMap.current.get(el);

        if (toSwahili) {
          if (!saved) {
            saved = {};
            originalAttrMap.current.set(el, saved);
          }
          if (!written) {
            written = {};
            lastWrittenAttrMap.current.set(el, written);
          }
          if (written[attr] !== undefined && val !== written[attr]) {
            saved[attr] = val;
          }
          if (saved[attr] === undefined) {
            saved[attr] = val;
          }
          const translated = translateToSwahili(saved[attr]);
          if (translated !== val) {
            written[attr] = translated;
            el.setAttribute(attr, translated);
          } else {
            written[attr] = val;
          }
        } else {
          if (saved && saved[attr] !== undefined && saved[attr] !== val) {
            el.setAttribute(attr, saved[attr]);
          }
          if (written) {
            delete written[attr];
          }
        }
      }
    };

    const walkSubtree = (container: Node, toSwahili: boolean) => {
      if (container.nodeType === Node.TEXT_NODE) {
        processTextNode(container as Text, toSwahili);
        return;
      }
      if (container.nodeType === Node.ELEMENT_NODE) {
        processElementAttrs(container as Element, toSwahili);
      }
      const walker = document.createTreeWalker(
        container,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
      );
      let node = walker.nextNode();
      while (node) {
        if (node.nodeType === Node.TEXT_NODE) {
          processTextNode(node as Text, toSwahili);
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          processElementAttrs(node as Element, toSwahili);
        }
        node = walker.nextNode();
      }
    };

    const walkPortals = (toSwahili: boolean) => {
      document.querySelectorAll(PORTAL_SELECTOR).forEach((el) => {
        if (!root.contains(el)) {
          walkSubtree(el, toSwahili);
        }
      });
    };

    // Initial pass on dashboard root + any active portals/toasters in document.body
    walkSubtree(root, isSwahili);
    walkPortals(isSwahili);

    if (!isSwahili) {
      return;
    }

    let rafId = 0;
    let timerId = 0;
    const pendingNodes = new Set<Node>();

    const flush = () => {
      timerId = 0;
      pendingNodes.forEach((n) => walkSubtree(n, true));
      pendingNodes.clear();
    };

    const schedule = (node: Node) => {
      pendingNodes.add(node);
      if (!rafId && !timerId) {
        // Yield past the paint frame so DOM translation never stalls interaction INP
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          timerId = window.setTimeout(flush, 0);
        });
      }
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList") {
          m.addedNodes.forEach((n) => schedule(n));
        } else if (m.type === "characterData" && m.target) {
          schedule(m.target);
        } else if (m.type === "attributes" && m.target) {
          schedule(m.target);
        }
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });

    // Observe Radix dropdown/dialog/tooltip portals and Sonner toasts appended to document.body
    const bodyObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((n) => {
          if (n.nodeType !== Node.ELEMENT_NODE) return;
          const el = n as Element;
          if (root.contains(el)) return;
          if (el.matches(PORTAL_SELECTOR) || el.querySelector(PORTAL_SELECTOR)) {
            schedule(el);
          }
        });
      }
    });
    bodyObserver.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      bodyObserver.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [language]);

  return (
    <div ref={rootRef} id="beeyield-dashboard-root" className="min-h-screen w-full">
      {children}
    </div>
  );
};

export default DashboardSwahiliTranslator;
