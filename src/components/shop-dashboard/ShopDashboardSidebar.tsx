import React, { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ShopNavGroup, ShopTabType } from "./types";

export interface ShopDashboardSidebarProps {
  navGroups: ShopNavGroup[];
  activeTab: ShopTabType;
  onSelectTab: (tab: ShopTabType) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ShopDashboardSidebar = React.memo(function ShopDashboardSidebar({
  navGroups,
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
}: ShopDashboardSidebarProps) {
  const [displayTab, setDisplayTab] = useState<ShopTabType>(activeTab);

  useEffect(() => {
    setDisplayTab(activeTab);
  }, [activeTab]);

  const handleClick = useCallback(
    (tab: ShopTabType) => {
      setDisplayTab(tab);
      onCloseMobile();
      onSelectTab(tab);
    },
    [onCloseMobile, onSelectTab],
  );

  const navContent = (
    <nav
      aria-label="Shop Dashboard Pages"
      className="flex flex-col gap-5 px-3 py-4"
    >
      {navGroups.map((group) => (
        <div key={group.title}>
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            {group.title}
          </div>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = displayTab === item.id;
              const hasBadge =
                typeof item.badge === "number" && item.badge > 0;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleClick(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors border cursor-pointer touch-manipulation select-none",
                      isActive
                        ? "bg-emerald-50 border-emerald-200/80 text-emerald-900 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                        : "border-transparent text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors pointer-events-none",
                        isActive
                          ? "bg-white border-emerald-200 text-beeyield-green"
                          : "bg-[#FAFAF8] border-neutral-200/70 text-neutral-500",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>

                    <span className="min-w-0 flex-1 pointer-events-none">
                      <span
                        className={cn(
                          "block text-sm truncate leading-tight",
                          isActive
                            ? "font-semibold text-emerald-900"
                            : "font-medium text-neutral-800",
                        )}
                      >
                        {item.label}
                      </span>
                      <span
                        className={cn(
                          "block text-[11px] truncate mt-0.5 leading-tight",
                          isActive ? "text-emerald-700" : "text-neutral-500",
                        )}
                      >
                        {item.description}
                      </span>
                    </span>

                    {hasBadge && (
                      <span
                        className={cn(
                          "inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums shrink-0 pointer-events-none",
                          isActive
                            ? "bg-beeyield-green text-white"
                            : "bg-neutral-100 text-neutral-700",
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      {/* Persistent Desktop Left Sidebar */}
      <aside className="hidden lg:block w-64 xl:w-72 shrink-0 border-r border-neutral-200/80 bg-white sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
        {navContent}
      </aside>

      {/* Mobile Slide-Over Left Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Shop Dashboard Navigation"
        >
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col border-r border-neutral-200">
            <div className="h-16 px-4 flex items-center justify-between border-b border-neutral-200/80 shrink-0">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full bg-beeyield-green ring-4 ring-emerald-50 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-neutral-900">
                  Shop Account
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-neutral-200/80 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer touch-manipulation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{navContent}</div>
          </aside>
        </div>
      )}
    </>
  );
});

export default ShopDashboardSidebar;
