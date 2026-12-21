import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { adminService, ActivityLog } from '@/services/adminService';
import {
    Search,
    History,
    Download,
    FileText,
    CreditCard,
    Shield,
    Activity,
    Clock,
    AlertCircle,
    RefreshCw,
    Layers,
    Users,
} from 'lucide-react';
import {
    ADMIN_CARD_CLASS,
    ADMIN_SECONDARY_BTN_CLASS,
    AdminSectionHeader,
    AdminKpiCard,
    AdminSearchToolbar,
    AdminEmptyState,
    getAdminStatusBadgeClass,
    downloadCsvFile,
} from '@/components/admin/AdminUiPrimitives';
import { safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

type CategoryFilter = 'all' | 'trace' | 'payment' | 'invoice' | 'document' | 'export' | 'account';

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
    all: 'All',
    trace: 'Traceability',
    payment: 'Payments',
    invoice: 'Invoices',
    document: 'Documents',
    export: 'Exports',
    account: 'Accounts',
};

const TIMEFRAME_OPTIONS = [
    { value: '1', label: 'Last 24 hours' },
    { value: '7', label: 'Last 7 days' },
    { value: '30', label: 'Last 30 days' },
    { value: '90', label: 'Last 90 days' },
];

function mapActionToStatus(action?: string): string {
    const a = String(action || '').toLowerCase().trim();
    if (['created', 'generated', 'approved', 'verified', 'completed', 'synced'].includes(a)) return 'approved';
    if (['updated', 'edited', 'modified', 'dispatched'].includes(a)) return 'processing';
    if (['viewed', 'downloaded', 'exported', 'requested'].includes(a)) return 'pending';
    if (['deleted', 'removed', 'failed', 'error', 'rejected'].includes(a)) return 'failed';
    return a;
}

function getActivityIcon(type?: string) {
    const t = String(type || '').toLowerCase();
    switch (t) {
        case 'trace':
            return <Search className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />;
        case 'invoice':
            return <FileText className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />;
        case 'payment':
            return <CreditCard className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />;
        case 'document':
        case 'export':
            return <Download className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />;
        case 'account':
            return <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />;
        default:
            return <History className="h-3.5 w-3.5 text-stone-500 dark:text-stone-400" />;
    }
}

export function ActivityLogTab() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [activities, setActivities] = useState<ActivityLog[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [lastSyncedAt, setLastSyncedAt] = useState<number>(0);
    const [searchQuery, setSearchQuery] = useState('');
    const [activityType, setActivityType] = useState<CategoryFilter>('all');
    const [days, setDays] = useState<string>('30');

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);
        const daysNum = parseInt(days, 10) || 30;
        const apiFilters: Record<string, any> = { days: daysNum };
        if (activityType !== 'all') {
            apiFilters.activity_type = activityType;
        }

        const [logsResult, statsResult] = await Promise.allSettled([
            adminService.getActivityLogs(apiFilters),
            adminService.getActivityStats(daysNum),
        ]);

        if (logsResult.status === 'fulfilled') {
            setActivities(Array.isArray(logsResult.value) ? logsResult.value : []);
        } else {
            console.error('Failed to load activity logs:', logsResult.reason);
            setError('Could not load live activity logs from the server. Try syncing again.');
        }

        if (statsResult.status === 'fulfilled' && statsResult.value && typeof statsResult.value === 'object') {
            setStats(statsResult.value);
        } else {
            setStats(null);
        }

        setLastSyncedAt(Date.now());
        setLoading(false);
    }, [days, activityType]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const computedStats = useMemo(() => {
        const derivedByType: Record<string, number> = {};
        const actors = new Set<string>();
        const cutoff24h = lastSyncedAt > 0 ? lastSyncedAt - 24 * 60 * 60 * 1000 : 0;
        let last24h = 0;

        for (const log of activities) {
            const key = String(log.activity_type || 'system').toLowerCase();
            derivedByType[key] = (derivedByType[key] || 0) + 1;
            const actor = log.user_email || log.user_name || 'System';
            actors.add(actor.toLowerCase());
            const ts = log.created_at ? new Date(log.created_at).getTime() : 0;
            if (cutoff24h > 0 && ts && ts >= cutoff24h) last24h++;
        }

        const apiByType =
            stats?.by_type && typeof stats.by_type === 'object' && Object.keys(stats.by_type).length > 0
                ? stats.by_type
                : null;
        const byType: Record<string, number> = apiByType || derivedByType;

        const apiTotal =
            typeof stats?.total_activities === 'number' && !Number.isNaN(stats.total_activities)
                ? stats.total_activities
                : null;

        const totalEvents = apiTotal !== null ? apiTotal : activities.length;

        const sortedCategories = Object.entries(byType)
            .map(([type, count]) => ({ type, count: Number(count) || 0 }))
            .filter((entry) => entry.count > 0)
            .sort((a, b) => b.count - a.count);

        return {
            totalEvents,
            byType,
            topCategory: sortedCategories[0] || null,
            activeCategoryCount: sortedCategories.length,
            uniqueActors: actors.size,
            last24h,
        };
    }, [activities, stats, lastSyncedAt]);

    const filteredActivities = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return activities;
        return activities.filter((log) =>
            [
                log.activity_type,
                log.action,
                log.entity_type,
                log.entity_reference,
                log.user_name,
                log.user_email,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q),
        );
    }, [activities, searchQuery]);

    const filterOptions = useMemo(() => {
        const keys: CategoryFilter[] = ['all', 'trace', 'payment', 'invoice', 'document', 'export', 'account'];
        return keys.map((id) => ({
            id,
            label: CATEGORY_LABELS[id],
            count: id === 'all' ? computedStats.totalEvents : computedStats.byType[id],
        }));
    }, [computedStats]);

    const handleExportCsv = useCallback(() => {
        downloadCsvFile(
            `beeyield-activity-log-${new Date().toISOString().slice(0, 10)}.csv`,
            ['Category', 'Action', 'Entity Type', 'Reference', 'Performed By', 'Email', 'Timestamp'],
            filteredActivities.map((log) => [
                log.activity_type || '',
                log.action || '',
                log.entity_type || '',
                log.entity_reference || '',
                log.user_name || 'System',
                log.user_email || '',
                safeFormatDateTime(log.created_at),
            ]),
        );
    }, [filteredActivities]);

    const hasActiveFilters = Boolean(searchQuery.trim()) || activityType !== 'all';

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <AdminSectionHeader
                icon={Activity}
                title="Activity Log"
                subtitle="Audit trail of administrative changes, traceability lookups, billing events, and data exports."
                badge={filteredActivities.length}
                onRefresh={loadData}
                refreshing={loading}
                actions={
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredActivities.length === 0}
                        className={ADMIN_SECONDARY_BTN_CLASS}
                    >
                        <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Export CSV</span>
                    </button>
                }
            />

            {error && (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p className="text-xs sm:text-sm font-medium">{error}</p>
                    </div>
                    <button
                        type="button"
                        onClick={loadData}
                        disabled={loading}
                        className={cn(ADMIN_SECONDARY_BTN_CLASS, 'h-8 px-3 text-xs shrink-0')}
                    >
                        <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                        <span>Sync</span>
                    </button>
                </div>
            )}

            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <AdminKpiCard
                    label="Total Events"
                    value={computedStats.totalEvents}
                    hint={days === '1' ? 'Within last 24 hours' : `Last ${days} days window`}
                    icon={Activity}
                    tone="emerald"
                    onClick={() => setActivityType('all')}
                />
                <AdminKpiCard
                    label={
                        computedStats.topCategory
                            ? `Top: ${computedStats.topCategory.type.charAt(0).toUpperCase()}${computedStats.topCategory.type.slice(1)}`
                            : 'Active Categories'
                    }
                    value={computedStats.topCategory ? computedStats.topCategory.count : computedStats.activeCategoryCount}
                    hint={`${computedStats.activeCategoryCount} active event stream${computedStats.activeCategoryCount === 1 ? '' : 's'}`}
                    icon={Layers}
                    tone="sky"
                    onClick={
                        computedStats.topCategory &&
                        (computedStats.topCategory.type as CategoryFilter) in CATEGORY_LABELS
                            ? () => setActivityType(computedStats.topCategory!.type as CategoryFilter)
                            : undefined
                    }
                />
                <AdminKpiCard
                    label="Last 24 Hours"
                    value={computedStats.last24h}
                    hint="Recent logged operations"
                    icon={Clock}
                    tone="amber"
                />
                <AdminKpiCard
                    label="Active Operators"
                    value={computedStats.uniqueActors}
                    hint="Distinct admins & services"
                    icon={Shield}
                    tone="neutral"
                />
            </div>

            <AdminSearchToolbar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder="Search event, action, user, or reference..."
                filters={filterOptions}
                activeFilter={activityType}
                onFilterChange={(id) => setActivityType(id as CategoryFilter)}
                rightSlot={
                    <select
                        value={days}
                        onChange={(e) => setDays(e.target.value)}
                        aria-label="Timeframe"
                        className="h-9 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all cursor-pointer"
                    >
                        {TIMEFRAME_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                }
            />

            <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-stone-50/80 dark:bg-stone-900/60 border-b border-stone-200/80 dark:border-stone-800 hover:bg-stone-50/80 dark:hover:bg-stone-900/60">
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Category
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Action
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Record &amp; Reference
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Performed By
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Date &amp; Time
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && activities.length === 0 ? (
                                Array.from({ length: 5 }).map((_, idx) => (
                                    <TableRow
                                        key={`skeleton-${idx}`}
                                        className="border-b border-stone-100 dark:border-stone-800/70 last:border-0"
                                    >
                                        <TableCell className="px-4 py-3.5">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                <div className="h-3.5 w-20 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-5 w-16 rounded-full bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="space-y-1.5">
                                                <div className="h-3.5 w-28 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                <div className="h-3 w-36 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="space-y-1.5">
                                                <div className="h-3.5 w-24 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                <div className="h-3 w-32 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-3.5 w-28 ml-auto rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : filteredActivities.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="p-0">
                                        <AdminEmptyState
                                            icon={Shield}
                                            title={hasActiveFilters ? 'No matching activity logs' : 'No activity recorded yet'}
                                            description={
                                                hasActiveFilters
                                                    ? 'Try clearing your search query or selecting a broader category and timeframe.'
                                                    : 'Administrative changes, trace lookups, and billing events for this timeframe will appear here.'
                                            }
                                            action={
                                                hasActiveFilters ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSearchQuery('');
                                                            setActivityType('all');
                                                        }}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        Reset filters
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={loadData}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        <RefreshCw className="w-3.5 h-3.5" />
                                                        <span>Sync logs</span>
                                                    </button>
                                                )
                                            }
                                        />
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredActivities.map((log) => (
                                    <TableRow
                                        key={log.id}
                                        className="border-b border-stone-100 dark:border-stone-800/70 last:border-0 hover:bg-stone-50/80 dark:hover:bg-stone-900/50 transition-colors"
                                    >
                                        <TableCell className="px-4 py-3">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-8 h-8 rounded-xl bg-stone-100/90 dark:bg-stone-800/90 border border-stone-200/70 dark:border-stone-700/70 flex items-center justify-center shrink-0">
                                                    {getActivityIcon(log.activity_type)}
                                                </div>
                                                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 capitalize">
                                                    {log.activity_type || 'system'}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <span
                                                className={cn(
                                                    'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize',
                                                    getAdminStatusBadgeClass(mapActionToStatus(log.action)),
                                                )}
                                            >
                                                {log.action || 'event'}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 capitalize">
                                                {(log.entity_type || 'Record').replace(/_/g, ' ')}
                                            </div>
                                            <div className="text-[11px] font-mono text-stone-500 dark:text-stone-400 truncate max-w-[220px]">
                                                {log.entity_reference || '—'}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                                {log.user_name || 'System'}
                                            </div>
                                            {log.user_email && (
                                                <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate max-w-[200px]">
                                                    {log.user_email}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums whitespace-nowrap">
                                            {safeFormatDateTime(log.created_at)}
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>

                {filteredActivities.length > 0 && (
                    <div className="px-4 py-2.5 bg-stone-50/70 dark:bg-stone-900/50 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span>
                            Showing{' '}
                            <strong className="text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                                {filteredActivities.length}
                            </strong>{' '}
                            {filteredActivities.length === 1 ? 'event' : 'events'}
                            {searchQuery.trim() ? ` matching "${searchQuery.trim()}"` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                            Window: {days === '1' ? '24h' : `${days}d`}
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}
