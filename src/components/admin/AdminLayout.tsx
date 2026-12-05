import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import AdminSidebar, { AdminNavItem } from './AdminSidebar';
import AdminHeader from './AdminHeader';
import { OfflineStatusBanner } from '@/components/common/OfflineStatusBanner';

interface AdminLayoutProps {
    children: React.ReactNode;
    activeTab: string;
    onTabChange: (tab: string) => void;
    onLogout: () => void;
    navItems: AdminNavItem[];
    onRefresh?: () => void;
}

const AdminLayout: React.FC<AdminLayoutProps> = ({
    children,
    activeTab,
    onTabChange,
    onLogout,
    navItems,
    onRefresh,
}) => {
    const [sidebarOpen, setSidebarOpen] = useState(false);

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
            cms: 'Content Manager',
            team: 'Team & Roles',
            pages: 'Sitemap',
            settings: 'System Settings',
        };
        return fallbacks[activeTab] || activeTab;
    }, [navItems, activeTab]);

    return (
        <div className="flex h-[100dvh] min-h-[100dvh] w-full bg-background overflow-hidden font-sans antialiased text-foreground selection:bg-primary/30 selection:text-foreground">
            <AdminSidebar
                activeTab={activeTab}
                onTabChange={onTabChange}
                onLogout={onLogout}
                navItems={navItems}
                open={sidebarOpen}
                onClose={() => setSidebarOpen(false)}
            />
            <main className="flex-1 flex flex-col h-full overflow-hidden relative transition-all duration-300">
                <OfflineStatusBanner />
                <AdminHeader
                    onLogout={onLogout}
                    activeTab={activeTab}
                    activeTabLabel={activeTabLabel}
                    navItems={navItems}
                    onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
                    onTabChange={onTabChange}
                    onRefresh={onRefresh}
                />
                {/* Content Area — exact BeeYield Dashboard viewport rhythm */}
                <div className="flex-1 overflow-y-auto overscroll-y-contain custom-scrollbar relative bg-muted/10 touch-pan-y">
                    <div className="w-full max-w-[1400px] mx-auto px-2.5 sm:px-4 md:px-6 py-2.5 sm:py-4 md:py-6 relative z-10 overflow-x-hidden">
                        <motion.div
                            key={activeTab}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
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
