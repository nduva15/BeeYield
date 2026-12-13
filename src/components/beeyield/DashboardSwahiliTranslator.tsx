import React, { useEffect, useRef } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { translateToSwahili } from "@/lib/swahiliDictionary";

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA"]);
const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"] as const;

/**
 * React-safe live Kiswahili translator for the entire BeeYield Dashboard.
 * Preserves React fiber structure by updating only leaf text nodeValue and
 * placeholder/title/aria-label attributes, keeping exact English originals
 * in WeakMaps so switching back to EN is instantaneous and lossless.
 */
export const DashboardSwahiliTranslator: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { language } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const originalTextMap = useRef<WeakMap<Text, string>>(new WeakMap());
  const originalAttrMap = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());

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
        const storedOriginal = originalTextMap.current.get(node);
        const sourceText = storedOriginal ?? current;
        if (storedOriginal === undefined) {
          originalTextMap.current.set(node, current);
        }
        const translated = translateToSwahili(sourceText);
        if (translated !== current) {
          node.nodeValue = translated;
        }
      } else {
        const original = originalTextMap.current.get(node);
        if (original !== undefined && original !== current) {
          node.nodeValue = original;
        }
      }
    };

    const processElementAttrs = (el: Element, toSwahili: boolean) => {
      if (shouldSkipElement(el)) return;
      for (const attr of TRANSLATABLE_ATTRS) {
        const val = el.getAttribute(attr);
        if (!val) continue;
        let saved = originalAttrMap.current.get(el);
        if (toSwahili) {
          if (!saved) {
            saved = {};
            originalAttrMap.current.set(el, saved);
          }
          if (saved[attr] === undefined) {
            saved[attr] = val;
          }
          const translated = translateToSwahili(saved[attr]);
          if (translated !== val) {
            el.setAttribute(attr, translated);
          }
        } else if (saved && saved[attr] !== undefined && saved[attr] !== val) {
          el.setAttribute(attr, saved[attr]);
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

    // Initial pass on dashboard root + any open Radix/portal dropdowns in body
    walkSubtree(root, isSwahili);

    if (!isSwahili) {
      // Also restore any open portal elements in document.body
      document.querySelectorAll("[data-radix-popper-content-wrapper], [role='dialog']").forEach((el) => {
        walkSubtree(el, false);
      });
      return;
    }

    let rafId = 0;
    const pendingNodes = new Set<Node>();

    const flush = () => {
      rafId = 0;
      pendingNodes.forEach((n) => walkSubtree(n, true));
      pendingNodes.clear();
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList") {
          m.addedNodes.forEach((n) => pendingNodes.add(n));
        } else if (m.type === "characterData" && m.target) {
          pendingNodes.add(m.target);
        }
      }
      if (!rafId && pendingNodes.size > 0) {
        rafId = window.requestAnimationFrame(flush);
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    // Also observe Radix dropdown/dialog portals appended to document.body
    const bodyObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((n) => {
          if (
            n.nodeType === Node.ELEMENT_NODE &&
            ((n as Element).hasAttribute("data-radix-popper-content-wrapper") ||
              (n as Element).getAttribute("role") === "dialog")
          ) {
            pendingNodes.add(n);
          }
        });
      }
      if (!rafId && pendingNodes.size > 0) {
        rafId = window.requestAnimationFrame(flush);
      }
    });
    bodyObserver.observe(document.body, { childList: true });

    return () => {
      observer.disconnect();
      bodyObserver.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [language]);

  return (
    <div ref={rootRef} id="beeyield-dashboard-root" className="min-h-screen w-full">
      {children}
    </div>
  );
};

export default DashboardSwahiliTranslator;
