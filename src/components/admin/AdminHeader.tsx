import React, { useMemo, useState } from 'react';
import {
    Menu,
    Sun,
    Moon,
    ChevronDown,
    LogOut,
    Compass,
    ShieldCheck,
    Search,
    RefreshCw,
    LayoutDashboard,
    X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { AdminNavItem } from './AdminSidebar';
import { FieldTimezoneIndicator } from '@/components/telemetry/FieldTimezoneIndicator';
import { Separator } from '@/components/ui/separator';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export interface AdminHeaderProps {
    onLogout: () => void;
    activeTab?: string;
    activeTabLabel?: string;
    navItems?: AdminNavItem[];
    onToggleSidebar?: () => void;
    onTabChange?: (tab: string) => void;
    onRefresh?: () => void;
    lastSyncedAt?: string | null;
    isSyncing?: boolean;
}

function formatNavBadge(badge?: number): string | null {
    if (typeof badge !== 'number' || !Number.isFinite(badge) || badge <= 0) {
        return null;
    }
    return badge > 99 ? '99+' : String(Math.floor(badge));
}

function formatSyncedLabel(lastSyncedAt?: string | null): string | null {
    if (!lastSyncedAt) return null;
    const trimmed = lastSyncedAt.trim();
    if (!trimmed) return null;

    // If caller already passed a short clock/relative string like "21:15" or "Just now"
    if (/^\d{1,2}:\d{2}(:\d{2})?(\s?[APap][Mm])?$/.test(trimmed)) {
        return trimmed;
    }

    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
        const d = new Date(parsed);
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    return trimmed;
}

const AdminHeader: React.FC<AdminHeaderProps> = ({
    onLogout,
    activeTab = 'overview',
    activeTabLabel = 'Admin Overview',
    navItems = [],
    onToggleSidebar,
    onTabChange,
    onRefresh,
    lastSyncedAt = null,
    isSyncing = false,
}) => {
    const navigate = useNavigate();
    const { theme, setTheme } = useTheme();
    const { user, cebaUser, beeyieldUser } = useAuth();
    const activeUser = cebaUser || user || beeyieldUser;

    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);
    const handleProfileMenuOpenChange = React.useCallback((open: boolean) => {
        React.startTransition(() => setProfileMenuOpen(open));
    }, []);
    const [dropdownQuery, setDropdownQuery] = useState('');

    const displayName =
        activeUser?.user_metadata?.full_name ||
        activeUser?.user_metadata?.name ||
        (activeUser?.email ? activeUser.email.split('@')[0] : 'Admin');
    const initials = displayName
        .split(/\s+/)
        .map((part: string) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
    const avatarUrl =
        activeUser?.user_metadata?.avatar_url || activeUser?.user_metadata?.picture || '';

    const isDark = theme === 'dark';

    const navCategories = useMemo(() => {
        const groups: Array<{ title: string; items: AdminNavItem[] }> = [];
        const standalone: AdminNavItem[] = [];

        for (const item of navItems) {
            if (item.hidden) continue;
            if (item.children && item.children.length > 0) {
                const visible = item.children.filter((c) => !c.hidden);
                if (visible.length > 0) {
                    groups.push({ title: item.label, items: visible });
                }
            } else {
                standalone.push(item);
            }
        }

        if (standalone.length > 0) {
            groups.push({ title: 'Operations & Access', items: standalone });
        }

        return groups;
    }, [navItems]);

    const filteredCategories = useMemo(() => {
        const q = dropdownQuery.trim().toLowerCase();
        if (!q) return navCategories;
        return navCategories
            .map((c) => ({
                ...c,
                items: c.items.filter(
                    (i) =>
                        i.label.toLowerCase().includes(q) ||
                        c.title.toLowerCase().includes(q)
                ),
            }))
            .filter((c) => c.items.length > 0);
    }, [navCategories, dropdownQuery]);

    const currentItem = useMemo(
        () => navCategories.flatMap((c) => c.items).find((i) => i.id === activeTab),
        [navCategories, activeTab]
    );
    const CurrentIcon = currentItem?.icon || LayoutDashboard;
    const currentBadgeText = formatNavBadge(currentItem?.badge);
    const syncedTimeLabel = useMemo(() => formatSyncedLabel(lastSyncedAt), [lastSyncedAt]);

    const handleTabSelect = (tabId: string) => {
        setDropdownOpen(false);
        setDropdownQuery('');
        if (onTabChange) {
            requestAnimationFrame(() => {
                React.startTransition(() => {
                    onTabChange(tabId);
                });
            });
        }
    };

    return (
        <header
            className={cn(
                'h-16 sticky top-0 z-40 flex items-center justify-between gap-2 px-3 sm:px-5 lg:px-7 transition-colors duration-200 shrink-0',
                'bg-white/90 dark:bg-[#12100E]/90 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800'
            )}
        >
            {/* Left: Mobile Sidebar Trigger & Fixed Left Views Directory Dropdown */}
            <div className="flex items-center gap-2 min-w-0 touch-manipulation">
                {onToggleSidebar && (
                    <button
                        type="button"
                        onClick={onToggleSidebar}
                        className="lg:hidden h-9 w-9 bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800/80 rounded-xl flex items-center justify-center transition-colors group shadow-[0_1px_2px_rgba(0,0,0,0.03)] shrink-0 active:scale-95 touch-manipulation cursor-pointer"
                        aria-label="Open BeeYield Admin Menu"
                        title="Open BeeYield Admin Menu"
                    >
                        <Menu className="w-4 h-4 text-stone-700 dark:text-stone-300 pointer-events-none select-none" />
                    </button>
                )}

                <DropdownMenu modal={false} open={dropdownOpen} onOpenChange={setDropdownOpen}>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            className="flex items-center gap-2 h-9 sm:h-10 px-2.5 sm:px-3 bg-white dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-50/90 dark:hover:bg-stone-800/80 rounded-xl transition-all group outline-none shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.03)] text-stone-900 dark:text-stone-100 active:scale-[0.99] touch-manipulation cursor-pointer"
                            title="BeeYield Admin Views Directory"
                            aria-label="BeeYield Admin Views Directory"
                        >
                            <div className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                                <CurrentIcon className="w-3.5 h-3.5" />
                            </div>
                            <span className="text-xs sm:text-[13px] font-semibold tracking-tight text-stone-900 dark:text-stone-100 flex items-center gap-1.5 leading-none">
                                <span className="truncate max-w-[120px] sm:max-w-[200px] pointer-events-none select-none">
                                    {activeTabLabel}
                                </span>
                                {currentBadgeText && (
                                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-semibold tabular-nums bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 pointer-events-none">
                                        {currentBadgeText}
                                    </span>
                                )}
                                <ChevronDown className="w-3.5 h-3.5 text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300 group-data-[state=open]:rotate-180 transition-transform duration-200 shrink-0" />
                            </span>
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="start"
                        sideOffset={8}
                        className="w-[min(calc(100vw-24px),340px)] sm:w-80 max-h-[75vh] overflow-y-auto rounded-2xl border border-stone-200/80 dark:border-stone-800 p-2.5 shadow-xl bg-white dark:bg-[#141210] text-stone-900 dark:text-stone-100 z-50 custom-scrollbar ring-1 ring-black/5 dark:ring-white/5 animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 touch-pan-y"
                    >
                        <div className="pb-2 mb-2 border-b border-stone-200/70 dark:border-stone-800/80">
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                                <input
                                    type="text"
                                    value={dropdownQuery}
                                    onChange={(e) => setDropdownQuery(e.target.value)}
                                    placeholder="Jump to section..."
                                    aria-label="Search admin sections"
                                    className="w-full h-9 bg-stone-50 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 rounded-xl pl-9 pr-8 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 outline-none focus:bg-white dark:focus:bg-stone-900 focus:border-emerald-600/70 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                                    onClick={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => e.stopPropagation()}
                                />
                                {dropdownQuery && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setDropdownQuery('');
                                        }}
                                        aria-label="Clear search"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {filteredCategories.length === 0 ? (
                            <p className="px-3 py-5 text-xs text-stone-500 dark:text-stone-400 text-center">
                                No section matches “{dropdownQuery}”.
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {filteredCategories.map((category) => (
                                    <div key={category.title} className="space-y-0.5">
                                        <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                                            {category.title}
                                        </p>
                                        <div className="space-y-0.5">
                                            {category.items.map((item) => {
                                                const ItemIcon = item.icon;
                                                const isActive = activeTab === item.id;
                                                const badgeText = formatNavBadge(item.badge);
                                                return (
                                                    <DropdownMenuItem
                                                        key={`${category.title}-${item.id}`}
                                                        onSelect={() => handleTabSelect(item.id)}
                                                        className={cn(
                                                            'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs cursor-pointer transition-colors touch-manipulation border',
                                                            isActive
                                                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 font-semibold border-emerald-200/70 dark:border-emerald-500/30 focus:bg-emerald-50 dark:focus:bg-emerald-500/20'
                                                                : 'border-transparent text-stone-700 dark:text-stone-300 font-medium hover:bg-stone-100/80 dark:hover:bg-stone-800/70 hover:text-stone-950 dark:hover:text-stone-100 focus:bg-stone-100/80 dark:focus:bg-stone-800/70'
                                                        )}
                                                    >
                                                        <ItemIcon
                                                            className={cn(
                                                                'w-4 h-4 flex-shrink-0 pointer-events-none',
                                                                isActive
                                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                                    : 'text-stone-400 dark:text-stone-500'
                                                            )}
                                                        />
                                                        <span className="truncate flex-1 select-none pointer-events-none">
                                                            {item.label}
                                                        </span>
                                                        <div className="flex items-center gap-1.5 shrink-0 pointer-events-none">
                                                            {badgeText && (
                                                                <span
                                                                    className={cn(
                                                                        'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums leading-none border',
                                                                        isActive
                                                                            ? 'bg-emerald-600/10 dark:bg-emerald-400/15 text-emerald-800 dark:text-emerald-200 border-emerald-300/70 dark:border-emerald-400/30'
                                                                            : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30'
                                                                    )}
                                                                >
                                                                    {badgeText}
                                                                </span>
                                                            )}
                                                            {isActive && (
                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                                            )}
                                                        </div>
                                                    </DropdownMenuItem>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            {/* Right: Live Sync Status, Sync Button, Timezone, Primary Emerald CTA, Theme Toggle, Profile */}
            <div className="flex items-center gap-2 shrink-0">
                <div className="hidden xl:block">
                    <FieldTimezoneIndicator />
                </div>

                {(isSyncing || syncedTimeLabel) && (
                    <div
                        role="status"
                        aria-live="polite"
                        className={cn(
                            'hidden md:inline-flex items-center gap-2 h-9 px-3 rounded-xl border text-xs font-medium tabular-nums select-none',
                            isSyncing
                                ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                                : 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                        )}
                    >
                        <span className="relative flex h-2 w-2 shrink-0">
                            <span
                                className={cn(
                                    'animate-ping absolute inline-flex h-full w-full rounded-full opacity-70',
                                    isSyncing ? 'bg-amber-500' : 'bg-emerald-500'
                                )}
                            />
                            <span
                                className={cn(
                                    'relative inline-flex rounded-full h-2 w-2',
                                    isSyncing ? 'bg-amber-500' : 'bg-emerald-500'
                                )}
                            />
                        </span>
                        <span>{isSyncing ? 'Syncing...' : `Synced ${syncedTimeLabel}`}</span>
                    </div>
                )}

                {onRefresh && (
                    <button
                        type="button"
                        onClick={onRefresh}
                        disabled={isSyncing}
                        aria-busy={isSyncing}
                        aria-label="Sync live admin data"
                        title={isSyncing ? 'Syncing live admin data...' : 'Sync live admin data'}
                        className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800/80 rounded-xl text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.03)] shrink-0 cursor-pointer disabled:opacity-60 disabled:pointer-events-none"
                    >
                        <RefreshCw
                            className={cn(
                                'w-3.5 h-3.5 text-stone-600 dark:text-stone-300 transition-colors',
                                isSyncing && 'animate-spin text-emerald-600 dark:text-emerald-400'
                            )}
                        />
                        <span className="hidden sm:inline">{isSyncing ? 'Syncing' : 'Sync'}</span>
                    </button>
                )}

                <button
                    type="button"
                    onClick={() => navigate('/beeyield-dashboard')}
                    className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs font-semibold shadow-xs transition-all duration-150 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-600/25 touch-manipulation shrink-0"
                >
                    <Compass className="w-3.5 h-3.5 pointer-events-none" />
                    <span className="pointer-events-none select-none">BeeYield Dashboard</span>
                </button>

                <button
                    type="button"
                    onClick={() => setTheme(isDark ? 'light' : 'dark')}
                    aria-label="Toggle theme"
                    title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    className="h-9 w-9 bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800/80 rounded-xl flex items-center justify-center transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.03)] shrink-0 cursor-pointer"
                >
                    {isDark ? (
                        <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                        <Moon className="w-4 h-4 text-stone-600 hover:text-stone-900 transition-colors" />
                    )}
                </button>

                {/* Profile Avatar Dropdown */}
                <DropdownMenu modal={false} open={profileMenuOpen} onOpenChange={handleProfileMenuOpenChange}>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            className="flex items-center gap-2 h-9 pl-1.5 pr-2 sm:pr-2.5 bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800/80 rounded-xl transition-colors group shadow-[0_1px_2px_rgba(0,0,0,0.03)] shrink-0 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 touch-manipulation cursor-pointer"
                            aria-label="Admin profile and account settings"
                        >
                            <div className="relative pointer-events-none select-none">
                                <div className="w-6 h-6 rounded-lg bg-emerald-600 flex items-center justify-center flex-shrink-0 overflow-hidden shadow-xs">
                                    {avatarUrl ? (
                                        <img
                                            src={avatarUrl}
                                            alt={displayName}
                                            decoding="async"
                                            className="w-full h-full object-cover pointer-events-none select-none"
                                        />
                                    ) : (
                                        <span className="text-white font-semibold text-[11px] leading-none">
                                            {initials || 'AD'}
                                        </span>
                                    )}
                                </div>
                                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-stone-900" />
                            </div>
                            <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 hidden md:inline max-w-[120px] truncate pointer-events-none select-none">
                                {displayName}
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300 transition-colors hidden sm:block shrink-0 pointer-events-none" />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        sideOffset={8}
                        className="w-72 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-2 shadow-xl bg-white dark:bg-[#141210] text-stone-900 dark:text-stone-100 z-50 ring-1 ring-black/5 dark:ring-white/5"
                    >
                        <div className="px-3 py-2.5 bg-stone-50 dark:bg-stone-900/70 rounded-xl mb-1.5 border border-stone-200/70 dark:border-stone-800/80">
                            <div className="flex items-center gap-2.5">
                                <div className="relative shrink-0">
                                    <div className="w-9 h-9 rounded-xl bg-emerald-600 overflow-hidden flex items-center justify-center shadow-xs">
                                        {avatarUrl ? (
                                            <img
                                                src={avatarUrl}
                                                alt={displayName}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <span className="text-white font-semibold text-xs">
                                                {initials || 'AD'}
                                            </span>
                                        )}
                                    </div>
                                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-stone-50 dark:ring-stone-900" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                                            {displayName}
                                        </p>
                                        <span className="px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 text-[10px] font-semibold uppercase tracking-wider inline-flex items-center gap-0.5 shrink-0">
                                            <ShieldCheck className="w-2.5 h-2.5" />
                                            Admin
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                                        {activeUser?.email || 'BeeYield Operations Admin'}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-1">
                            <DropdownMenuItem
                                onClick={() => navigate('/beeyield-dashboard')}
                                className="w-full px-2.5 py-2 text-xs rounded-xl cursor-pointer flex items-center gap-2.5 transition-colors text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/70 focus:bg-stone-100 dark:focus:bg-stone-800/70"
                            >
                                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Compass className="w-4 h-4" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="font-semibold text-stone-900 dark:text-stone-100 text-xs">
                                        BeeYield Dashboard
                                    </p>
                                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                                        Hives, Ceba AI &amp; field tools
                                    </p>
                                </div>
                            </DropdownMenuItem>

                            <div className="px-2.5 py-2 text-xs flex items-center justify-between rounded-xl bg-stone-50/80 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800/80">
                                <span className="text-[11px] font-medium text-stone-600 dark:text-stone-400 flex items-center gap-2">
                                    {isDark ? (
                                        <Moon className="w-3.5 h-3.5 text-amber-400" />
                                    ) : (
                                        <Sun className="w-3.5 h-3.5 text-amber-500" />
                                    )}
                                    Appearance
                                </span>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setTheme(isDark ? 'light' : 'dark');
                                    }}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200/80 dark:border-stone-700 shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:border-stone-300 dark:hover:border-stone-600 transition-colors cursor-pointer"
                                >
                                    {isDark ? 'Dark' : 'Light'}
                                </button>
                            </div>
                        </div>

                        <Separator className="my-1.5 bg-stone-200/80 dark:bg-stone-800" />

                        <DropdownMenuItem
                            onSelect={() => {
                                onLogout();
                            }}
                            className="w-full px-2.5 py-2 text-xs rounded-xl cursor-pointer flex items-center gap-2.5 transition-colors text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus:bg-rose-50 dark:focus:bg-rose-950/40 font-semibold"
                        >
                            <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200/70 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                                <LogOut className="w-4 h-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="font-semibold text-rose-600 dark:text-rose-400 text-xs">Sign Out</p>
                                <p className="text-[11px] text-rose-500/80 dark:text-rose-400/70 truncate">
                                    End admin session securely
                                </p>
                            </div>
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </header>
    );
};

const MemoAdminHeader = React.memo(AdminHeader);
MemoAdminHeader.displayName = 'AdminHeader';

export default MemoAdminHeader;
