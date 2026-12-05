import React, { useMemo, useState } from 'react';
import {
    Menu,
    Sun,
    Moon,
    ChevronDown,
    LogOut,
    Compass,
    ShieldCheck,
    Settings,
    Search,
    RefreshCw,
    LayoutDashboard,
    Edit,
    Users,
    Globe,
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

interface AdminHeaderProps {
    onLogout: () => void;
    activeTab?: string;
    activeTabLabel?: string;
    navItems?: AdminNavItem[];
    onToggleSidebar?: () => void;
    onTabChange?: (tab: string) => void;
    onRefresh?: () => void;
}

const AdminHeader: React.FC<AdminHeaderProps> = ({
    onLogout,
    activeTab = 'overview',
    activeTabLabel = 'Admin Overview',
    navItems = [],
    onToggleSidebar,
    onTabChange,
    onRefresh,
}) => {
    const navigate = useNavigate();
    const { theme, setTheme } = useTheme();
    const { user, beeyieldUser } = useAuth();
    const activeUser = user || beeyieldUser;

    const [dropdownOpen, setDropdownOpen] = useState(false);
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

        groups.push({
            title: 'System & Utilities',
            items: [
                { id: 'cms', label: 'Content Manager', icon: Edit },
                { id: 'team', label: 'User Directory', icon: Users },
                { id: 'pages', label: 'Sitemap', icon: Globe },
                { id: 'settings', label: 'System Settings', icon: Settings },
            ],
        });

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
                'h-16 sticky top-0 z-40 flex items-center justify-between px-3 sm:px-4 md:px-6 transition-all duration-300 shrink-0',
                'bg-white/95 dark:bg-[#100e0b]/95 backdrop-blur-md border-b border-stone-200/90 dark:border-stone-800 shadow-xs'
            )}
        >
            {/* Left: Mobile Sidebar Trigger & Admin Views Directory Dropdown (matches DashboardHeader 1:1) */}
            <div className="flex items-center gap-2 sm:gap-2.5 touch-manipulation">
                {onToggleSidebar && (
                    <button
                        type="button"
                        onClick={onToggleSidebar}
                        className="lg:hidden h-10 w-10 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-2xl flex items-center justify-center transition-transform duration-150 group shadow-xs shrink-0 active:scale-95 touch-manipulation cursor-pointer"
                        aria-label="Open BeeYield Admin Menu"
                        title="Open BeeYield Admin Menu"
                    >
                        <Menu className="w-5 h-5 text-amber-600 dark:text-amber-400 group-hover:scale-105 transition-transform pointer-events-none select-none" />
                    </button>
                )}

                <DropdownMenu open={dropdownOpen} onOpenChange={setDropdownOpen}>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            className="flex items-center gap-2 sm:gap-2.5 h-10 px-3 sm:px-3.5 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-2xl transition-all group outline-none shrink-0 shadow-xs text-stone-900 dark:text-white active:scale-95 touch-manipulation cursor-pointer"
                            title="BeeYield Admin Views Directory"
                            aria-label="BeeYield Admin Views Directory"
                        >
                            <div className="w-6 h-6 rounded-lg bg-amber-500/10 dark:bg-amber-500/20 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                                <CurrentIcon className="w-3.5 h-3.5" />
                            </div>
                            <span className="text-xs sm:text-sm font-bold tracking-tight text-stone-900 dark:text-white flex items-center gap-1.5 leading-none">
                                <span className="truncate max-w-[130px] sm:max-w-[200px] pointer-events-none select-none">
                                    {activeTabLabel}
                                </span>
                                <ChevronDown className="w-3.5 h-3.5 text-stone-400 group-hover:text-amber-500 group-data-[state=open]:rotate-180 transition-transform duration-200 shrink-0" />
                            </span>
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="start"
                        sideOffset={8}
                        className="w-[min(calc(100vw-24px),340px)] sm:w-84 max-h-[75vh] overflow-y-auto rounded-3xl border border-stone-200/90 dark:border-stone-800 p-3 shadow-2xl bg-white/98 dark:bg-[#181512]/98 backdrop-blur-2xl text-stone-900 dark:text-stone-100 z-50 custom-scrollbar ring-1 ring-black/5 dark:ring-white/5 animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 touch-pan-y"
                    >
                        <div className="p-1 mb-2.5 border-b border-stone-100 dark:border-stone-800/80">
                            <div className="relative">
                                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                                <input
                                    type="text"
                                    value={dropdownQuery}
                                    onChange={(e) => setDropdownQuery(e.target.value)}
                                    placeholder="Search admin sections..."
                                    aria-label="Search admin sections"
                                    className="w-full bg-stone-100/80 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-900 dark:text-white placeholder:text-stone-400 outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/30 transition-all"
                                    onClick={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => e.stopPropagation()}
                                />
                            </div>
                        </div>

                        {filteredCategories.length === 0 ? (
                            <p className="px-3 py-4 text-xs text-stone-400 text-center">
                                No section matches “{dropdownQuery}”.
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {filteredCategories.map((category) => (
                                    <div key={category.title} className="space-y-1">
                                        <p className="px-2.5 mb-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">
                                            {category.title}
                                        </p>
                                        <div className="space-y-0.5">
                                            {category.items.map((item) => {
                                                const ItemIcon = item.icon;
                                                const isActive = activeTab === item.id;
                                                return (
                                                    <DropdownMenuItem
                                                        key={`${category.title}-${item.id}`}
                                                        onSelect={() => handleTabSelect(item.id)}
                                                        className={cn(
                                                            'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-xs cursor-pointer transition-all touch-manipulation',
                                                            isActive
                                                                ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 font-bold border border-amber-500/30 shadow-xs'
                                                                : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/70 hover:text-stone-950 dark:hover:text-white active:bg-amber-500/10'
                                                        )}
                                                    >
                                                        <ItemIcon className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400 pointer-events-none" />
                                                        <span className="truncate flex-1 font-medium select-none pointer-events-none">
                                                            {item.label}
                                                        </span>
                                                        {isActive && (
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 pointer-events-none" />
                                                        )}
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

            {/* Right: Solar Timezone, Primary Emerald CTA, Refresh, Theme Toggle, Profile Dropdown */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                <div className="hidden lg:block">
                    <FieldTimezoneIndicator />
                </div>

                <button
                    type="button"
                    onClick={() => navigate('/beeyield-dashboard')}
                    className="hidden sm:inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold shadow-xs hover:shadow-md transition-all duration-150 active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/30 touch-manipulation shrink-0"
                >
                    <Compass className="w-4 h-4 pointer-events-none" />
                    <span className="pointer-events-none select-none">BeeYield Dashboard</span>
                </button>

                {onRefresh && (
                    <button
                        type="button"
                        onClick={onRefresh}
                        aria-label="Sync live admin data"
                        title="Sync live admin data"
                        className="h-10 w-10 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-2xl flex items-center justify-center transition-colors group shadow-xs shrink-0 cursor-pointer"
                    >
                        <RefreshCw className="w-4 h-4 text-stone-600 dark:text-stone-300 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors" />
                    </button>
                )}

                <button
                    type="button"
                    onClick={() => setTheme(isDark ? 'light' : 'dark')}
                    aria-label="Toggle theme"
                    title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    className="h-10 w-10 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-2xl flex items-center justify-center transition-colors group shadow-xs shrink-0 cursor-pointer"
                >
                    {isDark ? (
                        <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                        <Moon className="w-4 h-4 text-stone-600 group-hover:text-amber-600 transition-colors" />
                    )}
                </button>

                {/* Profile Avatar Dropdown — matches DashboardHeader 1:1 */}
                <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            className="flex items-center gap-2 sm:gap-2.5 h-10 pl-1.5 pr-2.5 sm:pr-3 bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:bg-amber-50/50 dark:hover:bg-stone-800/80 rounded-2xl transition-colors group shadow-xs shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-500/30 touch-manipulation cursor-pointer"
                            aria-label="Admin profile and account settings"
                        >
                            <div className="relative">
                                <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 p-[1.5px] flex items-center justify-center flex-shrink-0 overflow-hidden group-hover:scale-105 transition-transform shadow-xs">
                                    {avatarUrl ? (
                                        <img
                                            src={avatarUrl}
                                            alt={displayName}
                                            className="w-full h-full object-cover rounded-[10px]"
                                        />
                                    ) : (
                                        <div className="w-full h-full rounded-[10px] bg-amber-500 flex items-center justify-center text-white font-black text-[11px]">
                                            {initials || 'AD'}
                                        </div>
                                    )}
                                </div>
                                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-stone-900" />
                            </div>
                            <span className="text-xs font-bold text-stone-900 dark:text-white hidden md:inline max-w-[130px] truncate">
                                {displayName}
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-stone-400 group-hover:text-amber-500 transition-colors hidden sm:block shrink-0" />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        sideOffset={8}
                        className="w-72 rounded-3xl border border-stone-200/90 dark:border-stone-800 p-2.5 shadow-2xl bg-white/98 dark:bg-[#181512]/98 backdrop-blur-md text-stone-900 dark:text-stone-100 z-50 animate-in fade-in-0 zoom-in-95 ring-1 ring-black/5 dark:ring-white/5"
                    >
                        <div className="px-3 py-3 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-orange-500/10 rounded-2xl mb-2 border border-amber-500/20">
                            <div className="flex items-center gap-3">
                                <div className="relative shrink-0">
                                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-400 p-[2px] shadow-xs">
                                        {avatarUrl ? (
                                            <img
                                                src={avatarUrl}
                                                alt={displayName}
                                                className="w-full h-full rounded-[14px] object-cover"
                                            />
                                        ) : (
                                            <div className="w-full h-full rounded-[14px] bg-amber-500 flex items-center justify-center text-white font-black text-sm">
                                                {initials || 'AD'}
                                            </div>
                                        )}
                                    </div>
                                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#181512]" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white truncate">
                                            {displayName}
                                        </p>
                                        <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-0.5">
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
                                className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-amber-500/10 dark:hover:bg-amber-500/15 focus:bg-amber-500/10 group"
                            >
                                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Compass className="w-4 h-4" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="font-semibold text-stone-900 dark:text-white text-xs">
                                        BeeYield Dashboard
                                    </p>
                                    <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                                        Hives, Ceba AI &amp; field tools
                                    </p>
                                </div>
                            </DropdownMenuItem>

                            {onTabChange && (
                                <DropdownMenuItem
                                    onClick={() => handleTabSelect('settings')}
                                    className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-amber-500/10 dark:hover:bg-amber-500/15 focus:bg-amber-500/10 group"
                                >
                                    <div className="w-8 h-8 rounded-xl bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                                        <Settings className="w-4 h-4" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-stone-900 dark:text-white text-xs">
                                            System Settings
                                        </p>
                                        <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                                            Admin controls &amp; configuration
                                        </p>
                                    </div>
                                </DropdownMenuItem>
                            )}

                            <div className="px-3 py-2 text-xs flex items-center justify-between rounded-2xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800/80 my-1">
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
                                    className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700 shadow-xs hover:border-amber-400 transition-all flex items-center gap-1 cursor-pointer"
                                >
                                    {isDark ? '🌙 Dark Mode' : '☀️ Light Mode'}
                                </button>
                            </div>
                        </div>

                        <Separator className="my-1.5 bg-stone-200/80 dark:bg-stone-800" />

                        <DropdownMenuItem
                            onClick={onLogout}
                            className="w-full px-3 py-2.5 text-xs rounded-2xl cursor-pointer flex items-center gap-3 transition-all text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus:bg-rose-50 dark:focus:bg-rose-950/40 group font-semibold"
                        >
                            <div className="w-8 h-8 rounded-xl bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                                <LogOut className="w-4 h-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="font-bold text-rose-600 dark:text-rose-400 text-xs">Sign Out</p>
                                <p className="text-[10px] text-rose-500/80 dark:text-rose-400/70 truncate">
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

export default AdminHeader;
