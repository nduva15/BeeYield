import { memo, useCallback, useEffect, useMemo, useRef, useState, startTransition } from "react";
import { Search, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToolItem = { label: string; icon: LucideIcon; onClick: () => void; id?: string };
export type ToolGroup = { label: string; items: ToolItem[] };

/**
 * Permanent vertical tool rail. Every tool is its own full-width horizontal row
 * so nothing is buried inside a dropdown. On narrow screens it slides over as a drawer;
 * on desktop it sticks cleanly as a permanent vertical rail that remains active while working.
 */
const ToolSidebarButton = memo(function ToolSidebarButton({
  item,
  isActive,
  onSelect,
}: {
  item: ToolItem;
  isActive: boolean;
  onSelect: (item: ToolItem, buttonEl: HTMLButtonElement | null) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        onSelect(item, e.currentTarget);
      }}
      className={cn(
        "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs border border-transparent transition-colors duration-150 cursor-pointer touch-manipulation select-none active:scale-[0.99] data-[pending-active=true]:bg-amber-500/15 data-[pending-active=true]:border-amber-500/30 data-[pending-active=true]:text-foreground data-[pending-active=true]:font-semibold",
        isActive
          ? "bg-amber-500/15 border-amber-500/30 text-foreground font-semibold shadow-xs"
          : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0 pointer-events-none">
        <item.icon className={cn("w-4 h-4 flex-shrink-0", isActive ? "text-[#f59e0b]" : "text-[#f59e0b]/80")} />
        <span className="truncate pointer-events-none select-none">{item.label}</span>
      </div>
      {isActive && (
        <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b] shrink-0" />
      )}
    </button>
  );
});

const ToolSidebar = memo(function ToolSidebar({
  groups,
  open,
  onClose,
  activeTab,
}: {
  groups: ToolGroup[];
  open: boolean;
  onClose: () => void;
  activeTab?: string;
}) {
  const [query, setQuery] = useState("");
  const pendingElRef = useRef<HTMLButtonElement | null>(null);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const cancelPendingNav = useCallback(() => {
    if (pendingElRef.current) {
      pendingElRef.current.removeAttribute("data-pending-active");
      pendingElRef.current = null;
    }
    if (raf1Ref.current !== null) {
      window.cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      window.cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => cancelPendingNav, [cancelPendingNav]);

  useEffect(() => {
    if (pendingElRef.current) {
      pendingElRef.current.removeAttribute("data-pending-active");
      pendingElRef.current = null;
    }
  }, [activeTab]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => i.label.toLowerCase().includes(q)) }))
      .filter((g) => g.items.length > 0);
  }, [groups, query]);

  const triggerItem = useCallback(
    (item: ToolItem, buttonEl: HTMLButtonElement | null) => {
      if (item.id && item.id === activeTab && !pendingElRef.current) {
        if (typeof window !== "undefined" && window.innerWidth < 1024) {
          onClose();
        }
        return;
      }
      cancelPendingNav();
      // ZERO synchronous React setState inside onClick: prevents React's discrete-event SyncLane
      // from flushing pending dashboard work inside the click handler (keeps INP < 16ms).
      if (buttonEl) {
        buttonEl.setAttribute("data-pending-active", "true");
        pendingElRef.current = buttonEl;
      }
      const runTransition = () => {
        timerRef.current = null;
        startTransition(() => {
          if (typeof window !== "undefined" && window.innerWidth < 1024) {
            onClose();
          }
          item.onClick();
        });
      };
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        raf1Ref.current = window.requestAnimationFrame(() => {
          raf1Ref.current = null;
          raf2Ref.current = window.requestAnimationFrame(() => {
            raf2Ref.current = null;
            timerRef.current = window.setTimeout(runTransition, 0);
          });
        });
      } else {
        timerRef.current = window.setTimeout(runTransition, 0);
      }
    },
    [activeTab, cancelPendingNav, onClose],
  );

  return (
    <>
      {open && (
        <button
          aria-label="Close tools"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-background/70 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        className={cn(
          "fixed lg:static inset-y-0 left-0 z-40 w-72 flex-shrink-0 border-r border-border bg-sidebar flex flex-col transition-transform duration-200 select-none",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-border">
          <img src="/favicon.svg" alt="BeeYield Logo" className="h-7 w-7 object-contain rounded-full shadow-xs shrink-0 block" onError={(e) => { (e.target as HTMLImageElement).src = "/favicon-192.png"; }} />
          <div className="flex items-center h-7 min-w-0 flex-1"><span className="font-sans text-sm font-bold text-[#f59e0b] leading-none truncate translate-y-[2px]">BeeYield Dashboard</span></div>
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="ml-auto p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 py-2 border-b border-border">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools"
              aria-label="Search tools"
              className="w-full bg-background border border-border rounded-lg pl-8 pr-2 py-1.5 text-xs outline-none focus:border-amber-500/60 text-foreground"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto custom-scrollbar px-2 py-2 space-y-4 [contain:layout_style]">
          {filtered.length === 0 && (
            <p className="px-2 text-xs text-muted-foreground">No tool matches “{query}”.</p>
          )}
          {filtered.map((g) => (
            <div key={g.label}>
              <p className="px-2 mb-1 text-xs uppercase font-bold tracking-wider text-[#f59e0b]">{g.label}</p>
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const isActive = Boolean(
                    activeTab && (
                      item.id === activeTab ||
                      ((activeTab === 'beeyield' || activeTab === 'hives') && (item.id === 'beeyield' || item.id === 'hives'))
                    )
                  );

                  return (
                    <ToolSidebarButton
                      key={item.label}
                      item={item}
                      isActive={isActive}
                      onSelect={triggerItem}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
});

export default ToolSidebar;
