import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { adminService, TracingHistory as HistoryItem } from '@/services/adminService';
import {
    QrCode,
    Globe,
    Smartphone,
    Monitor,
    Search,
    RefreshCw,
    Database,
    ShieldCheck,
    Download,
    AlertCircle,
    CheckCircle2,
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

type TraceFilter = 'all' | 'qr_scan' | 'web' | 'verified';

const TIMEFRAME_OPTIONS = [
    { value: '7', label: 'Last 7 days' },
    { value: '30', label: 'Last 30 days' },
    { value: '90', label: 'Last 90 days' },
];

function getSourceIcon(source?: string) {
    if (String(source || '').toLowerCase() === 'qr_scan') {
        return <QrCode className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />;
    }
    return <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />;
}

function getDeviceIcon(device?: string) {
    if (device && device.toLowerCase().includes('mobile')) {
        return <Smartphone className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />;
    }
    return <Monitor className="h-3.5 w-3.5 text-stone-500 dark:text-stone-400" />;
}

export function TracingHistoryTab() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [traces, setTraces] = useState<HistoryItem[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [days, setDays] = useState<string>('30');
    const [sourceFilter, setSourceFilter] = useState<TraceFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);
        const daysNum = parseInt(days, 10) || 30;

        const [tracesResult, statsResult] = await Promise.allSettled([
            adminService.getHistory({ days: daysNum }),
            adminService.getHistoryStats(daysNum),
        ]);

        if (tracesResult.status === 'fulfilled') {
            setTraces(Array.isArray(tracesResult.value) ? tracesResult.value : []);
        } else {
            console.error('Failed to load tracing history:', tracesResult.reason);
            setError('Could not load live batch tracing history from the server. Try syncing again.');
        }

        if (statsResult.status === 'fulfilled' && statsResult.value && typeof statsResult.value === 'object') {
            setStats(statsResult.value);
        } else {
            setStats(null);
        }

        setLoading(false);
    }, [days]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const computedStats = useMemo(() => {
        let derivedQr = 0;
        let derivedWeb = 0;
        let derivedVerified = 0;
        let derivedMobile = 0;
        const batchSet = new Set<string>();

        for (const t of traces) {
            if (String(t.trace_source || '').toLowerCase() === 'qr_scan') derivedQr++;
            else derivedWeb++;
            if (t.is_authenticated) derivedVerified++;
            if (t.device_type?.toLowerCase().includes('mobile')) derivedMobile++;
            if (t.batch_code) batchSet.add(t.batch_code);
        }

        const totalTraces =
            typeof stats?.total_traces === 'number' && !Number.isNaN(stats.total_traces)
                ? stats.total_traces
                : traces.length;
        const qrScans =
            typeof stats?.by_source?.qr_scan === 'number' && !Number.isNaN(stats.by_source.qr_scan)
                ? stats.by_source.qr_scan
                : derivedQr;
        const uniqueBatches =
            typeof stats?.unique_batches === 'number' && !Number.isNaN(stats.unique_batches)
                ? stats.unique_batches
                : batchSet.size;
        const verifiedScans =
            typeof stats?.authenticated_traces === 'number' && !Number.isNaN(stats.authenticated_traces)
                ? stats.authenticated_traces
                : derivedVerified;

        const qrPct = totalTraces > 0 ? Math.round((qrScans / totalTraces) * 100) : 0;
        const verifiedPct = totalTraces > 0 ? Math.round((verifiedScans / totalTraces) * 100) : 0;

        return {
            totalTraces,
            qrScans,
            webLookups: derivedWeb,
            uniqueBatches,
            verifiedScans,
            mobileCount: derivedMobile,
            qrPct,
            verifiedPct,
        };
    }, [traces, stats]);

    const filteredTraces = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return traces.filter((t) => {
            const isQr = String(t.trace_source || '').toLowerCase() === 'qr_scan';
            if (sourceFilter === 'qr_scan' && !isQr) return false;
            if (sourceFilter === 'web' && isQr) return false;
            if (sourceFilter === 'verified' && !t.is_authenticated) return false;
            if (!q) return true;
            return [t.batch_code, t.honey_type, t.farmer_name, t.trace_source, t.device_type]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q);
        });
    }, [traces, sourceFilter, searchQuery]);

    const filterOptions = useMemo(
        () => [
            { id: 'all', label: 'All Lookups', count: traces.length },
            {
                id: 'qr_scan',
                label: 'QR Scans',
                count: traces.filter((t) => String(t.trace_source || '').toLowerCase() === 'qr_scan').length,
            },
            { id: 'web', label: 'Web', count: computedStats.webLookups },
            {
                id: 'verified',
                label: 'Verified',
                count: traces.filter((t) => Boolean(t.is_authenticated)).length,
            },
        ],
        [traces, computedStats.webLookups],
    );

    const visibleUniqueBatches = useMemo(
        () => new Set(filteredTraces.map((t) => t.batch_code).filter(Boolean)).size,
        [filteredTraces],
    );

    const handleExportCsv = useCallback(() => {
        downloadCsvFile(
            `beeyield-tracing-history-${new Date().toISOString().slice(0, 10)}.csv`,
            ['Batch Code', 'Honey Variety', 'Producer', 'Lookup Source', 'Device', 'Authenticated', 'Timestamp'],
            filteredTraces.map((t) => [
                t.batch_code || '',
                t.honey_type || 'Raw Honey',
                t.farmer_name || 'BeeYield Producer',
                (t.trace_source || 'web').replace(/_/g, ' '),
                t.device_type || 'Web Browser',
                t.is_authenticated ? 'Verified' : 'Public',
                safeFormatDateTime(t.created_at),
            ]),
        );
    }, [filteredTraces]);

    const hasActiveFilters = Boolean(searchQuery.trim()) || sourceFilter !== 'all';

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <AdminSectionHeader
                icon={QrCode}
                title="Tracing History"
                subtitle="Live telemetry of customer QR jar scans and public batch authenticity lookups."
                badge={filteredTraces.length}
                onRefresh={loadData}
                refreshing={loading}
                actions={
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredTraces.length === 0}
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
                    label="Total Lookups"
                    value={computedStats.totalTraces}
                    hint={`Last ${days} days window`}
                    icon={Search}
                    tone="emerald"
                    onClick={() => setSourceFilter('all')}
                />
                <AdminKpiCard
                    label="QR Jar Scans"
                    value={computedStats.qrScans}
                    hint={`${computedStats.qrPct}% of total lookups`}
                    icon={QrCode}
                    tone="amber"
                    onClick={() => setSourceFilter('qr_scan')}
                />
                <AdminKpiCard
                    label="Unique Batches"
                    value={computedStats.uniqueBatches}
                    hint="Distinct honey lots traced"
                    icon={Database}
                    tone="sky"
                />
                <AdminKpiCard
                    label="Verified Scans"
                    value={computedStats.verifiedScans}
                    hint={`${computedStats.verifiedPct}% authenticated`}
                    icon={ShieldCheck}
                    tone="emerald"
                    onClick={() => setSourceFilter('verified')}
                />
            </div>

            <AdminSearchToolbar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder="Search batch code, variety, producer, device..."
                filters={filterOptions}
                activeFilter={sourceFilter}
                onFilterChange={(id) => setSourceFilter(id as TraceFilter)}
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
                                    Batch Code
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Variety &amp; Producer
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Lookup Source
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Device &amp; Trust
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Timestamp
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && traces.length === 0 ? (
                                Array.from({ length: 5 }).map((_, idx) => (
                                    <TableRow
                                        key={`skeleton-${idx}`}
                                        className="border-b border-stone-100 dark:border-stone-800/70 last:border-0"
                                    >
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-6 w-24 rounded-lg bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="space-y-1.5">
                                                <div className="h-3.5 w-28 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                <div className="h-3 w-32 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-6 w-20 rounded-full bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-4 w-28 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-3.5 w-28 ml-auto rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : filteredTraces.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="p-0">
                                        <AdminEmptyState
                                            icon={QrCode}
                                            title={hasActiveFilters ? 'No matching tracing events' : 'No tracing events recorded'}
                                            description={
                                                hasActiveFilters
                                                    ? 'Adjust your search query or source filter to see more lookup records.'
                                                    : 'Customer QR jar scans and public batch verification lookups will appear here.'
                                            }
                                            action={
                                                hasActiveFilters ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSearchQuery('');
                                                            setSourceFilter('all');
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
                                                        <span>Sync traces</span>
                                                    </button>
                                                )
                                            }
                                        />
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredTraces.map((trace) => (
                                    <TableRow
                                        key={trace.id}
                                        className="border-b border-stone-100 dark:border-stone-800/70 last:border-0 hover:bg-stone-50/80 dark:hover:bg-stone-900/50 transition-colors"
                                    >
                                        <TableCell className="px-4 py-3">
                                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg font-mono text-xs font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30">
                                                {trace.batch_code || '—'}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                                {trace.honey_type || 'Raw Honey'}
                                            </div>
                                            <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                                {trace.farmer_name || 'BeeYield Producer'}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700">
                                                {getSourceIcon(trace.trace_source)}
                                                {(trace.trace_source || 'web').replace(/_/g, ' ')}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 capitalize">
                                                    {getDeviceIcon(trace.device_type)}
                                                    <span>{trace.device_type || 'Web Browser'}</span>
                                                </span>
                                                {trace.is_authenticated && (
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                                                            getAdminStatusBadgeClass('verified'),
                                                        )}
                                                    >
                                                        <CheckCircle2 className="w-3 h-3" />
                                                        Verified
                                                    </span>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums whitespace-nowrap">
                                            {safeFormatDateTime(trace.created_at)}
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>

                {filteredTraces.length > 0 && (
                    <div className="px-4 py-2.5 bg-stone-50/70 dark:bg-stone-900/50 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span>
                            Showing{' '}
                            <strong className="text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                                {filteredTraces.length}
                            </strong>{' '}
                            {filteredTraces.length === 1 ? 'lookup' : 'lookups'} across{' '}
                            <strong className="text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                                {visibleUniqueBatches}
                            </strong>{' '}
                            {visibleUniqueBatches === 1 ? 'batch' : 'batches'}
                        </span>
                        <span className="font-mono tabular-nums">Window: {days}d</span>
                    </div>
                )}
            </div>
        </div>
    );
}
