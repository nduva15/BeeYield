import React from 'react';
import {
    Menu,
    Sun,
    Moon,
    ChevronRight,
    LogOut,
    Compass,
    ShieldCheck,
    Settings,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface AdminHeaderProps {
    onLogout: () => void;
    activeTabLabel?: string;
    onToggleSidebar?: () => void;
    onTabChange?: (tab: string) => void;
}

const AdminHeader: React.FC<AdminHeaderProps> = ({
    onLogout,
    activeTabLabel = 'Overview',
    onToggleSidebar,
    onTabChange,
}) => {
    const navigate = useNavigate();
    const { theme, setTheme } = useTheme();
    const { user, beeyieldUser } = useAuth();
    const activeUser = user || beeyieldUser;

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

    const isDark = theme === 'dark';

    return (
        <header className="h-14 flex items-center justify-between gap-3 px-4 sm:px-6 bg-background/90 backdrop-blur-md border-b border-border sticky top-0 z-30 shrink-0">
            {/* Left: Mobile drawer toggle + Active section breadcrumb */}
            <div className="flex items-center gap-2.5 min-w-0">
                {onToggleSidebar && (
                    <button
                        type="button"
                        onClick={onToggleSidebar}
                        aria-label="Toggle admin sidebar"
                        className="p-2 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors lg:hidden"
                    >
                        <Menu className="w-4 h-4" />
                    </button>
                )}

                <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm">
                    <span className="text-muted-foreground font-medium hidden sm:inline">
                        BeeYield Admin
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/60 hidden sm:inline shrink-0" />
                    <span className="font-semibold text-foreground truncate">
                        {activeTabLabel}
                    </span>
                </div>
            </div>

            {/* Right: Tools shortcut, Theme toggle, Profile menu */}
            <div className="flex items-center gap-2 shrink-0">
                <button
                    type="button"
                    onClick={() => navigate('/beeyield-dashboard')}
                    className="hidden sm:inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-card hover:bg-muted/60 text-xs font-semibold text-foreground transition-colors"
                >
                    <Compass className="w-3.5 h-3.5 text-[#f59e0b]" />
                    <span>BeeYield Tools</span>
                </button>

                <button
                    type="button"
                    onClick={() => setTheme(isDark ? 'light' : 'dark')}
                    aria-label="Toggle theme"
                    title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    className="w-8 h-8 rounded-lg border border-border bg-card hover:bg-muted/60 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                >
                    {isDark ? <Sun className="w-4 h-4 text-[#f59e0b]" /> : <Moon className="w-4 h-4" />}
                </button>

                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            className="flex items-center gap-2 pl-2 pr-2.5 h-8 rounded-lg border border-border bg-card hover:bg-muted/60 transition-colors"
                        >
                            <div className="w-6 h-6 rounded-full bg-amber-500/20 border border-amber-500/40 text-[#f59e0b] flex items-center justify-center text-[10px] font-bold">
                                {initials || 'AD'}
                            </div>
                            <span className="text-xs font-semibold text-foreground hidden md:inline max-w-[140px] truncate">
                                {displayName}
                            </span>
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel className="font-normal">
                            <div className="flex flex-col space-y-1">
                                <div className="flex items-center gap-1.5">
                                    <ShieldCheck className="w-3.5 h-3.5 text-[#f59e0b]" />
                                    <p className="text-xs font-semibold text-foreground truncate">{displayName}</p>
                                </div>
                                {activeUser?.email && (
                                    <p className="text-[11px] text-muted-foreground truncate">
                                        {activeUser.email}
                                    </p>
                                )}
                            </div>
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => navigate('/beeyield-dashboard')}>
                            <Compass className="w-4 h-4 mr-2 text-[#f59e0b]" />
                            BeeYield Tools Dashboard
                        </DropdownMenuItem>
                        {onTabChange && (
                            <DropdownMenuItem onClick={() => onTabChange('settings')}>
                                <Settings className="w-4 h-4 mr-2 text-muted-foreground" />
                                System Settings
                            </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            onClick={onLogout}
                            className="text-destructive focus:text-destructive"
                        >
                            <LogOut className="w-4 h-4 mr-2" />
                            Sign out
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </header>
    );
};

export default AdminHeader;
