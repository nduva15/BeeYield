import React, { useCallback, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import AdminSidebar, { AdminNavItem } from './AdminSidebar';
import AdminHeader from './AdminHeader';
import { OfflineStatusBanner } from '@/components/common/OfflineStatusBanner';

export interface AdminLayoutProps {
    children: React.ReactNode;
    activeTab: string;
    onTabChange: (tab: string) => void;
    onLogout: () => void;
    navItems: AdminNavItem[];
    onRefresh?: () => void;
    lastSyncedAt?: string | null;
    isSyncing?: boolean;
}

const AdminLayout: React.FC<AdminLayoutProps> = ({
    children,
    activeTab,
    onTabChange,
    onLogout,
    navItems,
    onRefresh,
    lastSyncedAt = null,
    isSyncing = false,
}) => {
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const closeSidebar = useCallback(() => setSidebarOpen(false), []);
    const toggleSidebar = useCallback(() => setSidebarOpen((prev) => !prev), []);

    const activeTabLabel = useMemo(() => {
        for (const item of navItems) {
            if (item.id === activeTab) return item.label;
            if (item.children) {
                const match = item.children.find((c) => c.id === activeTab);
                if (match) return match.label;
            }
        }
        const fallbacks: Record<string, string> = {
            overview: 'Admin Overview',
            team: 'Team & Roles',
        };
        return fallbacks[activeTab] || activeTab;
    }, [navItems, activeTab]);

    return (
        <div className="flex h-[100dvh] min-h-[100dvh] w-full bg-[#F8F7F4] dark:bg-[#0E0D0B] overflow-hidden font-sans antialiased text-stone-900 dark:text-stone-100 selection:bg-emerald-500/20 selection:text-emerald-950 dark:selection:text-emerald-100">
            <AdminSidebar
                activeTab={activeTab}
                onTabChange={onTabChange}
                onLogout={onLogout}
                navItems={navItems}
                open={sidebarOpen}
                onClose={closeSidebar}
            />
            <main className="flex-1 flex flex-col h-full min-w-0 overflow-hidden relative bg-[#F8F7F4] dark:bg-[#0E0D0B]">
                <OfflineStatusBanner />
                <AdminHeader
                    onLogout={onLogout}
                    activeTab={activeTab}
                    activeTabLabel={activeTabLabel}
                    navItems={navItems}
                    onToggleSidebar={toggleSidebar}
                    onTabChange={onTabChange}
                    onRefresh={onRefresh}
                    lastSyncedAt={lastSyncedAt}
                    isSyncing={isSyncing}
                />
                {/* Content Canvas */}
                <div className="flex-1 overflow-y-auto overscroll-y-contain custom-scrollbar relative bg-[#F8F7F4] dark:bg-[#0E0D0B] touch-pan-y">
                    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 relative z-10 overflow-x-hidden">
                        <motion.div
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="w-full max-w-full overflow-x-hidden"
                        >
                            {children}
                        </motion.div>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default AdminLayout;
