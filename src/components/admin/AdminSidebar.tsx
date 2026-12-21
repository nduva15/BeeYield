import React, { memo, useCallback, useEffect, useMemo, useRef, useState, startTransition } from 'react';
import { cn } from '@/lib/utils';
import {
    LucideIcon, Search, X, LogOut, Compass
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

export interface AdminNavItem {
    id: string;
    label: string;
    icon: LucideIcon;
    badge?: number;
    hidden?: boolean;
    children?: AdminNavItem[];
}

export interface AdminSidebarProps {
    className?: string;
    activeTab: string;
    onTabChange: (tab: string) => void;
    onLogout: () => void;
    navItems: AdminNavItem[];
    open?: boolean;
    onClose?: () => void;
}

interface AdminNavGroup {
    label: string;
    items: AdminNavItem[];
}

function formatNavBadge(badge?: number): string | null {
    if (typeof badge !== 'number' || !Number.isFinite(badge) || badge <= 0) {
        return null;
    }
    return badge > 99 ? '99+' : String(Math.floor(badge));
}

const AdminSidebarButton = memo(function AdminSidebarButton({
    item,
    isActive,
    onSelect,
}: {
    item: AdminNavItem;
    isActive: boolean;
    onSelect: (id: string, buttonEl: HTMLButtonElement | null) => void;
}) {
    const Icon = item.icon;
    const badgeText = formatNavBadge(item.badge);

    return (
        <button
            type="button"
            onClick={(e) => onSelect(item.id, e.currentTarget)}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
                'group w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-[13px] border transition-all duration-150 cursor-pointer touch-manipulation select-none active:scale-[0.99]',
                'data-[pending-active=true]:bg-emerald-50 dark:data-[pending-active=true]:bg-emerald-500/15 data-[pending-active=true]:text-emerald-900 dark:data-[pending-active=true]:text-emerald-200 data-[pending-active=true]:border-emerald-200/70 dark:data-[pending-active=true]:border-emerald-500/30',
                isActive
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 border-emerald-200/70 dark:border-emerald-500/30 font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                    : 'border-transparent text-stone-600 dark:text-stone-400 font-medium hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100/80 dark:hover:bg-stone-800/60',
            )}
        >
            <div className="flex items-center gap-2.5 min-w-0 pointer-events-none">
                <Icon
                    className={cn(
                        'w-4 h-4 flex-shrink-0 transition-colors',
                        isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-stone-400 dark:text-stone-500 group-hover:text-stone-700 dark:group-hover:text-stone-300',
                    )}
                />
                <span className="truncate pointer-events-none select-none">
                    {item.label}
                </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 pointer-events-none">
                {badgeText && (
                    <span
                        className={cn(
                            'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums leading-none border',
                            isActive
                                ? 'bg-emerald-600/10 dark:bg-emerald-400/15 text-emerald-800 dark:text-emerald-200 border-emerald-300/70 dark:border-emerald-400/30'
                                : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30',
                        )}
                    >
                        {badgeText}
                    </span>
                )}
                {isActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                )}
            </div>
        </button>
    );
});

/**
 * BeeYield Admin vertical operations rail:
 * Clean light/dark surface, live emerald status mark, instant search filter,
 * emerald active highlights with amber indicators & live count badges,
 * and responsive mobile slide-over drawer.
 */
const AdminSidebar: React.FC<AdminSidebarProps> = memo(({
    className,
    activeTab,
    onTabChange,
    onLogout,
    navItems,
    open = false,
    onClose,
}) => {
    const [query, setQuery] = useState('');
    const navigate = useNavigate();
    const { user, beeyieldUser } = useAuth();
    const currentUser = user || beeyieldUser;

    const groups: AdminNavGroup[] = useMemo(() => {
        const source = navItems.filter((i) => !i.hidden);
        const built: AdminNavGroup[] = [];
        const standalone: AdminNavItem[] = [];

        for (const item of source) {
            if (item.children && item.children.length > 0) {
                const seen = new Set<string>();
                const uniqueChildren = item.children.filter((c) => {
                    if (c.hidden) return false;
                    const key = `${c.id}:${c.label}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                });
                if (uniqueChildren.length > 0) {
                    built.push({ label: item.label, items: uniqueChildren });
                }
            } else {
                standalone.push(item);
            }
        }

        if (standalone.length > 0) {
            built.push({ label: 'Operations & Access', items: standalone });
        }

        return built;
    }, [navItems]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return groups;
        return groups
            .map((g) => ({
                ...g,
                items: g.items.filter(
                    (i) =>
                        i.label.toLowerCase().includes(q) ||
                        g.label.toLowerCase().includes(q),
                ),
            }))
            .filter((g) => g.items.length > 0);
    }, [groups, query]);

    const pendingElRef = useRef<HTMLButtonElement | null>(null);
    const raf1Ref = useRef<number | null>(null);
    const raf2Ref = useRef<number | null>(null);
    const timerRef = useRef<number | null>(null);

    const cancelPendingNav = useCallback(() => {
        if (pendingElRef.current) {
            pendingElRef.current.removeAttribute('data-pending-active');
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
            pendingElRef.current.removeAttribute('data-pending-active');
            pendingElRef.current = null;
        }
    }, [activeTab]);

    const handleSelect = useCallback((id: string, buttonEl: HTMLButtonElement | null) => {
        if (id === activeTab && !pendingElRef.current) {
            if (typeof window !== 'undefined' && window.innerWidth < 1024 && onClose) {
                onClose();
            }
            return;
        }
        cancelPendingNav();
        // ZERO synchronous React setState inside onClick so discrete SyncLane never flushes heavy renders
        if (buttonEl) {
            buttonEl.setAttribute('data-pending-active', 'true');
            pendingElRef.current = buttonEl;
        }
        const runTransition = () => {
            timerRef.current = null;
            startTransition(() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024 && onClose) {
                    onClose();
                }
                onTabChange(id);
            });
        };
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            raf1Ref.current = window.requestAnimationFrame(() => {
                raf1Ref.current = null;
                raf2Ref.current = window.requestAnimationFrame(() => {
                    raf2Ref.current = null;
                    timerRef.current = window.setTimeout(runTransition, 16);
                });
            });
        } else {
            timerRef.current = window.setTimeout(runTransition, 0);
        }
    }, [activeTab, cancelPendingNav, onClose, onTabChange]);

    return (
        <>
            {open && onClose && (
                <button
                    type="button"
                    aria-label="Close admin menu"
                    onClick={onClose}
                    className="fixed inset-0 z-30 bg-stone-950/40 dark:bg-black/60 backdrop-blur-[2px] lg:hidden"
                />
            )}

            <aside
                className={cn(
                    'fixed lg:static inset-y-0 left-0 z-40 w-[264px] flex-shrink-0 border-r border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#12100E] flex flex-col transition-transform duration-200 select-none',
                    open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
                    className,
                )}
            >
                {/* Brand Header */}
                <div className="flex items-center gap-2.5 h-16 px-4 border-b border-stone-200/80 dark:border-stone-800 shrink-0">
                    <div className="relative shrink-0">
                        <div className="h-8 w-8 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 flex items-center justify-center p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                            <img
                                src="/favicon.svg"
                                alt="BeeYield Logo"
                                className="h-full w-full object-contain block"
                                onError={(e) => {
                                    (e.target as HTMLImageElement).src = '/favicon-192.png';
                                }}
                            />
                        </div>
                        <span
                            title="Live backend connected"
                            className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5"
                        >
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 ring-2 ring-white dark:ring-[#12100E]" />
                        </span>
                    </div>

                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                            <span className="font-display text-sm font-bold tracking-tight text-stone-900 dark:text-stone-100 leading-none truncate">
                                BeeYield Admin
                            </span>
                        </div>
                        <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 leading-none mt-1 truncate">
                            Operations Console
                        </p>
                    </div>

                    {onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close menu"
                            className="ml-auto p-1.5 rounded-lg border border-stone-200/80 dark:border-stone-800 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer lg:hidden"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>

                {/* Live Search */}
                <div className="px-3 py-2.5 border-b border-stone-200/70 dark:border-stone-800/80 shrink-0">
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-stone-500 pointer-events-none" />
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search sections..."
                            aria-label="Search admin sections"
                            className="w-full h-9 bg-stone-50/90 dark:bg-stone-900/80 border border-stone-200/80 dark:border-stone-800 rounded-xl pl-8 pr-7 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 outline-none focus:bg-white dark:focus:bg-stone-900 focus:border-emerald-600/70 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery('')}
                                aria-label="Clear section search"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Grouped Navigation */}
                <nav
                    aria-label="Admin sections"
                    className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-3 space-y-5 [contain:layout_style_paint]"
                >
                    {filtered.length === 0 && (
                        <p className="px-2.5 py-2 text-xs text-stone-500 dark:text-stone-400">
                            No section matches “{query}”.
                        </p>
                    )}
                    {filtered.map((group) => (
                        <div key={group.label}>
                            <p className="px-2.5 mb-1.5 text-[11px] uppercase font-semibold tracking-wider text-stone-400 dark:text-stone-500">
                                {group.label}
                            </p>
                            <div className="space-y-0.5">
                                {group.items.map((item) => {
                                    const isActive = activeTab === item.id;
                                    return (
                                        <AdminSidebarButton
                                            key={`${group.label}-${item.id}-${item.label}`}
                                            item={item}
                                            isActive={isActive}
                                            onSelect={handleSelect}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>

                {/* Compact Footer Actions */}
                <div className="p-2.5 border-t border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#12100E] space-y-1 shrink-0">
                    <button
                        type="button"
                        onClick={() => navigate('/beeyield-dashboard')}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100/80 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
                    >
                        <Compass className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">Open BeeYield Tools</span>
                    </button>
                    <button
                        type="button"
                        onClick={onLogout}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/80 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                            Sign out{currentUser?.email ? ` · ${currentUser.email}` : ''}
                        </span>
                    </button>
                </div>
            </aside>
        </>
    );
});

AdminSidebar.displayName = 'AdminSidebar';

export default AdminSidebar;
