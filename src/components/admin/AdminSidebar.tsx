import React, { useMemo, useState, startTransition } from 'react';
import { cn } from '@/lib/utils';
import {
    LucideIcon, Search, X, LogOut, LayoutDashboard, FileText, Inbox,
    FolderOpen, ShoppingCart, MessageSquare, Mail, BarChart2, Users,
    Settings, Layers, Edit, Globe, Activity, Compass
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

export interface AdminNavItem {
    id: string;
    label: string;
    icon: LucideIcon;
    hidden?: boolean;
    children?: AdminNavItem[];
}

interface AdminSidebarProps {
    className?: string;
    activeTab: string;
    onTabChange: (tab: string) => void;
    onLogout: () => void;
    navItems: AdminNavItem[];
    open?: boolean;
    onClose?: () => void;
}

const defaultNavStructure: AdminNavItem[] = [
    {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        children: [
            { id: 'overview', label: 'Analytics', icon: BarChart2 },
            { id: 'stats', label: 'Live Status', icon: Activity },
            { id: 'reports', label: 'Reports', icon: FileText },
        ],
    },
    { id: 'content', label: 'Content Hub', icon: FileText },
    { id: 'menu-layout', label: 'Menu Layout', icon: Layers },
    { id: 'inbox', label: 'Inbox', icon: Inbox },
    { id: 'file-manager', label: 'Assets', icon: FolderOpen },
    { id: 'orders', label: 'Omnichannel', icon: ShoppingCart },
    { id: 'contact', label: 'Support Chat', icon: MessageSquare },
    { id: 'newsletter', label: 'Campaigns', icon: Mail },
];

interface AdminNavGroup {
    label: string;
    items: AdminNavItem[];
}

/**
 * BeeYield Admin vertical tool rail — matches BeeYield Tools' ToolSidebar 1:1:
 * theme-reactive `bg-sidebar` / `border-border`, live search filter, flat grouped
 * amber-accented rows (no buried dropdowns), and responsive mobile slide-over drawer.
 */
const AdminSidebar: React.FC<AdminSidebarProps> = ({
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
        const source = (navItems.length > 0 ? navItems : defaultNavStructure).filter((i) => !i.hidden);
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

        built.push({
            label: 'System & Utilities',
            items: [
                { id: 'cms', label: 'Content Manager', icon: Edit },
                { id: 'team', label: 'User Directory', icon: Users },
                { id: 'pages', label: 'Sitemap', icon: Globe },
                { id: 'settings', label: 'System Settings', icon: Settings },
            ],
        });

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

    const handleSelect = (id: string) => {
        setTimeout(() => {
            startTransition(() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024 && onClose) {
                    onClose();
                }
                onTabChange(id);
            });
        }, 0);
    };

    return (
        <>
            {open && onClose && (
                <button
                    type="button"
                    aria-label="Close admin menu"
                    onClick={onClose}
                    className="fixed inset-0 z-30 bg-background/70 backdrop-blur-sm lg:hidden"
                />
            )}

            <aside
                className={cn(
                    'fixed lg:static inset-y-0 left-0 z-40 w-72 flex-shrink-0 border-r border-border bg-sidebar flex flex-col transition-transform duration-200 select-none',
                    open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
                    className,
                )}
            >
                {/* Brand Header — matches ToolSidebar */}
                <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-border">
                    <img
                        src="/favicon.svg"
                        alt="BeeYield Logo"
                        className="h-7 w-7 object-contain rounded-full shadow-xs shrink-0 block"
                        onError={(e) => {
                            (e.target as HTMLImageElement).src = '/favicon-192.png';
                        }}
                    />
                    <div className="flex items-center h-7 min-w-0 flex-1">
                        <span className="font-display text-sm font-bold text-[#f59e0b] leading-none truncate translate-y-[1px]">
                            BeeYield Admin
                        </span>
                    </div>
                    {onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close menu"
                            className="ml-auto p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors lg:hidden"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>

                {/* Live Search — matches ToolSidebar */}
                <div className="px-3 py-2 border-b border-border">
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search admin tools"
                            aria-label="Search admin tools"
                            className="w-full bg-background border border-border rounded-lg pl-8 pr-2 py-1.5 text-xs outline-none focus:border-amber-500/60 text-foreground placeholder:text-muted-foreground"
                        />
                    </div>
                </div>

                {/* Grouped Navigation */}
                <nav className="flex-1 overflow-y-auto custom-scrollbar px-2 py-2 space-y-4">
                    {filtered.length === 0 && (
                        <p className="px-2 text-xs text-muted-foreground">
                            No section matches “{query}”.
                        </p>
                    )}
                    {filtered.map((group) => (
                        <div key={group.label}>
                            <p className="px-2 mb-1 text-[10px] uppercase font-bold tracking-wider text-[#f59e0b]">
                                {group.label}
                            </p>
                            <div className="space-y-0.5">
                                {group.items.map((item) => {
                                    const isActive = activeTab === item.id;
                                    const Icon = item.icon;
                                    return (
                                        <button
                                            key={`${group.label}-${item.id}-${item.label}`}
                                            type="button"
                                            onClick={() => handleSelect(item.id)}
                                            className={cn(
                                                'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs transition-all duration-150 cursor-pointer touch-manipulation select-none active:scale-[0.99]',
                                                isActive
                                                    ? 'bg-amber-500/15 border border-amber-500/30 text-foreground font-semibold shadow-xs'
                                                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/60',
                                            )}
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <Icon
                                                    className={cn(
                                                        'w-4 h-4 flex-shrink-0',
                                                        isActive ? 'text-[#f59e0b]' : 'text-[#f59e0b]/80',
                                                    )}
                                                />
                                                <span className="truncate pointer-events-none select-none">
                                                    {item.label}
                                                </span>
                                            </div>
                                            {isActive && (
                                                <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b] shrink-0" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>

                {/* Footer Quick Switch & Sign Out */}
                <div className="p-2.5 border-t border-border space-y-1 bg-sidebar">
                    <button
                        type="button"
                        onClick={() => navigate('/beeyield-dashboard')}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                        <Compass className="w-4 h-4 text-[#f59e0b]/80 shrink-0" />
                        <span className="truncate">Open BeeYield Tools</span>
                    </button>
                    <button
                        type="button"
                        onClick={onLogout}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                            Sign out{currentUser?.email ? ` (${currentUser.email})` : ''}
                        </span>
                    </button>
                </div>
            </aside>
        </>
    );
};

export default AdminSidebar;
