import React, { useMemo, useState } from 'react';
import AdminSidebar, { AdminNavItem } from './AdminSidebar';
import AdminHeader from './AdminHeader';
import { OfflineStatusBanner } from '@/components/common/OfflineStatusBanner';

interface AdminLayoutProps {
    children: React.ReactNode;
    activeTab: string;
    onTabChange: (tab: string) => void;
    onLogout: () => void;
    navItems: AdminNavItem[];
}

const AdminLayout: React.FC<AdminLayoutProps> = ({
    children,
    activeTab,
    onTabChange,
    onLogout,
    navItems,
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
            overview: 'Overview',
            cms: 'Content Manager',
            team: 'User Directory',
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
            <main className="flex-1 flex flex-col h-full overflow-hidden relative bg-background">
                <OfflineStatusBanner />
                <AdminHeader
                    onLogout={onLogout}
                    activeTabLabel={activeTabLabel}
                    onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
                    onTabChange={onTabChange}
                />
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 md:px-6 py-4 sm:py-6">
                        {children}
                    </div>
                </div>
            </main>
        </div>
    );
};

export default AdminLayout;
