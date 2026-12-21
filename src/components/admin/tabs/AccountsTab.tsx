import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { adminService, AccountRecord } from '@/services/adminService';
import { supabase } from '@/integrations/supabase/client';
import { supabaseBeeYield } from '@/lib/supabase';
import { formatBeeYieldOccupation, normalizeBeeYieldOccupation } from '@/lib/beeyieldOnboarding';
import {
    LinkedFarmerBundle,
    buildFallbackFarmerBundle,
    findLinkedFarmerForEntity,
    safeFormatDate,
} from '@/lib/adminFarmerLinkage';
import {
    Users,
    RefreshCw,
    Sprout,
    Box,
    Briefcase,
    ChevronRight,
    CheckCircle2,
    Clock,
    Download,
    MapPin,
    Phone,
    ArrowUpDown,
    ShieldCheck,
    AlertCircle,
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
import { cn } from '@/lib/utils';

type OccupationFilter = 'all' | 'farmer' | 'apiarist' | 'pollination';
type VerificationFilter = 'all' | 'verified' | 'pending';
type SortOption = 'newest' | 'yield_desc' | 'hives_desc' | 'name_asc';

const occupationBadgeStyle = (occ?: string | null) => {
    const norm = normalizeBeeYieldOccupation(occ);
    if (norm === 'farmer') {
        return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30';
    }
    if (norm === 'apiarist') {
        return 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30';
    }
    if (norm === 'pollination') {
        return 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/30';
    }
    return 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200/80 dark:border-stone-700';
};

const occupationAvatarStyle = (occ?: string | null) => {
    const norm = normalizeBeeYieldOccupation(occ);
    if (norm === 'farmer') {
        return 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300';
    }
    if (norm === 'apiarist') {
        return 'bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-500/30 text-amber-800 dark:text-amber-300';
    }
    if (norm === 'pollination') {
        return 'bg-sky-50 dark:bg-sky-500/15 border-sky-200/80 dark:border-sky-500/30 text-sky-700 dark:text-sky-300';
    }
    return 'bg-stone-100 dark:bg-stone-800 border-stone-200/80 dark:border-stone-700 text-stone-600 dark:text-stone-300';
};

interface AccountsTabProps {
    linkedDirectory?: LinkedFarmerBundle[];
    onSelectFarmer?: (farmer: LinkedFarmerBundle) => void;
    onRefreshParent?: () => void;
}

export function AccountsTab({
    linkedDirectory = [],
    onSelectFarmer,
    onRefreshParent,
}: AccountsTabProps) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [accounts, setAccounts] = useState<AccountRecord[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [occupationFilter, setOccupationFilter] = useState<OccupationFilter>('all');
    const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>('all');
    const [sortBy, setSortBy] = useState<SortOption>('newest');
    const [searchQuery, setSearchQuery] = useState('');

    const loadData = useCallback(async (silent = false) => {
        if (!silent) {
            setLoading(true);
            setError(null);
        }

        const [accountsResult, statsResult] = await Promise.allSettled([
            adminService.getAccountRegistry(),
            adminService.getAccountStats(),
        ]);

        if (accountsResult.status === 'fulfilled') {
            setAccounts(Array.isArray(accountsResult.value) ? accountsResult.value : []);
            setError(null);
        } else {
            console.error('Failed to load account registry:', accountsResult.reason);
            if (!silent) {
                setError('Could not reach the live account registry endpoint. Showing linked directory data if available.');
            }
        }

        if (statsResult.status === 'fulfilled' && statsResult.value && typeof statsResult.value === 'object') {
            setStats(statsResult.value);
        } else if (!silent) {
            setStats(null);
        }

        if (!silent) setLoading(false);
    }, []);

    useEffect(() => {
        void loadData(false);
    }, [loadData]);

    // Auto-update live whenever any user updates their profile/occupation in onboarding
    useEffect(() => {
        const channels: any[] = [];
        const subscribe = (client: any, name: string) => {
            try {
                if (!client?.channel) return;
                const ch = client
                    .channel(name)
                    .on(
                        'postgres_changes',
                        { event: '*', schema: 'public', table: 'profiles' },
                        () => {
                            void loadData(true);
                        },
                    )
                    .subscribe();
                channels.push({ client, ch });
            } catch {
                // ignore if realtime unavailable
            }
        };

        subscribe(supabase, 'accounts-tab-profiles-main');
        subscribe(supabaseBeeYield, 'accounts-tab-profiles-beeyield');

        const intervalId = window.setInterval(() => {
            void loadData(true);
        }, 30000);

        return () => {
            window.clearInterval(intervalId);
            channels.forEach(({ client, ch }) => {
                try {
                    client.removeChannel?.(ch);
                } catch {
                    // ignore
                }
            });
        };
    }, [loadData]);

    const effectiveAccounts = useMemo(() => {
        if (accounts.length > 0) return accounts;
        return linkedDirectory.map((b) => ({
            id: b.userId || b.id,
            email: b.email,
            full_name: b.name,
            phone: b.phone,
            region: b.region || b.locationDisplay,
            farm_name: b.farmName,
            occupation: b.occupation,
            user_role_type: b.occupation,
            heard_from: b.heardFrom,
            account_type: b.occupation || 'beekeeper',
            verification_status: b.verificationStatus,
            is_active: b.isActive,
            created_at: b.createdAt,
        })) as AccountRecord[];
    }, [accounts, linkedDirectory]);

    const enrichedAccounts = useMemo(() => {
        return effectiveAccounts.map((acc) => {
            const linked = findLinkedFarmerForEntity(acc, linkedDirectory);
            const rawOcc = acc.occupation || acc.user_role_type || acc.account_type;
            const normOcc = normalizeBeeYieldOccupation(rawOcc);
            const displayName =
                acc.full_name ||
                [acc.first_name, acc.last_name].filter(Boolean).join(' ') ||
                'Member';
            const isVerified = String(acc.verification_status || '').toLowerCase() === 'verified';
            const apiariesCount = Number(linked?.apiaries.length ?? (acc as any).apiaries_count ?? 0);
            const hivesCount = Number(linked?.hives.length ?? (acc as any).hives_count ?? 0);
            const harvestsCount = Number(linked?.harvests.length ?? (acc as any).harvests_count ?? 0);
            const batchesCount = Number(linked?.batches.length ?? (acc as any).batches_count ?? 0);
            const totalHarvestKg = Number(linked?.totalHarvestKg ?? (acc as any).total_harvest_kg ?? 0);
            const createdTs = acc.created_at ? new Date(acc.created_at).getTime() || 0 : 0;

            return {
                acc,
                linked,
                rawOcc,
                normOcc,
                displayName,
                isVerified,
                apiariesCount,
                hivesCount,
                harvestsCount,
                batchesCount,
                totalHarvestKg,
                createdTs,
            };
        });
    }, [effectiveAccounts, linkedDirectory]);

    const occupationCounts = useMemo(() => {
        const derived = { farmer: 0, apiarist: 0, pollination: 0, unspecified: 0, verified: 0 };
        for (const item of enrichedAccounts) {
            if (item.normOcc === 'farmer') derived.farmer++;
            else if (item.normOcc === 'apiarist') derived.apiarist++;
            else if (item.normOcc === 'pollination') derived.pollination++;
            else derived.unspecified++;
            if (item.isVerified) derived.verified++;
        }
        return {
            farmer:
                typeof stats?.occupation_counts?.farmer === 'number'
                    ? stats.occupation_counts.farmer
                    : derived.farmer,
            apiarist:
                typeof stats?.occupation_counts?.apiarist === 'number'
                    ? stats.occupation_counts.apiarist
                    : derived.apiarist,
            pollination:
                typeof stats?.occupation_counts?.pollination === 'number'
                    ? stats.occupation_counts.pollination
                    : derived.pollination,
            unspecified: derived.unspecified,
            verified: derived.verified,
        };
    }, [enrichedAccounts, stats]);

    const filteredAccounts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const filtered = enrichedAccounts.filter((item) => {
            if (occupationFilter !== 'all' && item.normOcc !== occupationFilter) {
                return false;
            }
            if (verificationFilter === 'verified' && !item.isVerified) return false;
            if (verificationFilter === 'pending' && item.isVerified) return false;
            if (!q) return true;
            const hay = [
                item.acc.email,
                item.displayName,
                item.acc.phone,
                item.acc.region,
                item.acc.farm_name,
                item.acc.heard_from,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });

        return [...filtered].sort((a, b) => {
            if (sortBy === 'yield_desc') return b.totalHarvestKg - a.totalHarvestKg || b.hivesCount - a.hivesCount;
            if (sortBy === 'hives_desc') return b.hivesCount - a.hivesCount || b.totalHarvestKg - a.totalHarvestKg;
            if (sortBy === 'name_asc') return a.displayName.localeCompare(b.displayName);
            return b.createdTs - a.createdTs;
        });
    }, [enrichedAccounts, occupationFilter, verificationFilter, searchQuery, sortBy]);

    const summaryTotals = useMemo(() => {
        return filteredAccounts.reduce(
            (acc, row) => {
                acc.apiaries += row.apiariesCount;
                acc.hives += row.hivesCount;
                acc.harvestKg += row.totalHarvestKg;
                acc.harvests += row.harvestsCount;
                acc.batches += row.batchesCount;
                if (row.totalHarvestKg > acc.maxYieldKg) acc.maxYieldKg = row.totalHarvestKg;
                return acc;
            },
            { apiaries: 0, hives: 0, harvestKg: 0, harvests: 0, batches: 0, maxYieldKg: 0 },
        );
    }, [filteredAccounts]);

    const totalAccountCount =
        typeof stats?.total_accounts === 'number' && !Number.isNaN(stats.total_accounts)
            ? stats.total_accounts
            : effectiveAccounts.length;
    const distributionDenom = Math.max(
        1,
        occupationCounts.farmer +
            occupationCounts.apiarist +
            occupationCounts.pollination +
            occupationCounts.unspecified,
    );
    const verifiedPct =
        effectiveAccounts.length > 0
            ? Math.round((occupationCounts.verified / effectiveAccounts.length) * 100)
            : 0;

    const occupationFilterOptions = useMemo(
        () => [
            { id: 'all', label: 'All', count: effectiveAccounts.length },
            { id: 'farmer', label: formatBeeYieldOccupation('farmer') || 'Farmer', count: occupationCounts.farmer },
            {
                id: 'apiarist',
                label: formatBeeYieldOccupation('apiarist') || 'Apiarist',
                count: occupationCounts.apiarist,
            },
            {
                id: 'pollination',
                label: formatBeeYieldOccupation('pollination') || 'Pollination',
                count: occupationCounts.pollination,
            },
        ],
        [effectiveAccounts.length, occupationCounts],
    );

    const handleRefresh = useCallback(() => {
        void loadData(false);
        onRefreshParent?.();
    }, [loadData, onRefreshParent]);

    const handleExportCsv = useCallback(() => {
        downloadCsvFile(
            `beeyield-accounts-${new Date().toISOString().slice(0, 10)}.csv`,
            [
                'Name',
                'Email',
                'Phone',
                'Occupation',
                'Farm / Region',
                'Apiaries',
                'Hives',
                'Harvest (kg)',
                'Harvests',
                'Batches',
                'Status',
                'Joined',
            ],
            filteredAccounts.map((r) => [
                r.displayName,
                r.acc.email || '',
                r.acc.phone || '',
                formatBeeYieldOccupation(r.rawOcc) || 'Unspecified',
                r.acc.farm_name || r.acc.region || '',
                r.apiariesCount,
                r.hivesCount,
                r.totalHarvestKg.toFixed(1),
                r.harvestsCount,
                r.batchesCount,
                r.isVerified ? 'Verified' : 'Pending',
                safeFormatDate(r.acc.created_at),
            ]),
        );
    }, [filteredAccounts]);

    const hasActiveFilters =
        Boolean(searchQuery.trim()) || occupationFilter !== 'all' || verificationFilter !== 'all';

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <AdminSectionHeader
                icon={Users}
                title="User Account Registry"
                subtitle="Live BeeYield member directory linked to occupation, apiaries, hives, harvests, and traceability batches."
                badge={totalAccountCount}
                onRefresh={handleRefresh}
                refreshing={loading}
                actions={
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredAccounts.length === 0}
                        className={ADMIN_SECONDARY_BTN_CLASS}
                    >
                        <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Export CSV</span>
                    </button>
                }
            />

            {error && effectiveAccounts.length === 0 && (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p className="text-xs sm:text-sm font-medium">{error}</p>
                    </div>
                    <button
                        type="button"
                        onClick={handleRefresh}
                        disabled={loading}
                        className={cn(ADMIN_SECONDARY_BTN_CLASS, 'h-8 px-3 text-xs shrink-0')}
                    >
                        <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                        <span>Sync</span>
                    </button>
                </div>
            )}

            {/* KPI Strip */}
            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <AdminKpiCard
                    label="Total Accounts"
                    value={totalAccountCount}
                    hint={`${verifiedPct}% verified`}
                    icon={Users}
                    tone="emerald"
                    onClick={() => setOccupationFilter('all')}
                />
                <AdminKpiCard
                    label="Farmers"
                    value={occupationCounts.farmer}
                    hint={`${Math.round((occupationCounts.farmer / distributionDenom) * 100)}% of network`}
                    icon={Sprout}
                    tone="emerald"
                    onClick={() => setOccupationFilter('farmer')}
                />
                <AdminKpiCard
                    label="Apiarists"
                    value={occupationCounts.apiarist}
                    hint={`${Math.round((occupationCounts.apiarist / distributionDenom) * 100)}% of network`}
                    icon={Box}
                    tone="amber"
                    onClick={() => setOccupationFilter('apiarist')}
                />
                <AdminKpiCard
                    label="Pollination"
                    value={occupationCounts.pollination}
                    hint={`${Math.round((occupationCounts.pollination / distributionDenom) * 100)}% of network`}
                    icon={Briefcase}
                    tone="sky"
                    onClick={() => setOccupationFilter('pollination')}
                />
            </div>

            {/* Portfolio & Occupation Distribution Strip */}
            <div className={cn(ADMIN_CARD_CLASS, 'p-4 sm:p-5 space-y-3')}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400">
                            <ShieldCheck className="w-4 h-4" />
                        </span>
                        <div>
                            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                Network Mix &amp; Active Footprint
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400">
                                Showing{' '}
                                <span className="font-mono font-semibold text-stone-900 dark:text-stone-100">
                                    {filteredAccounts.length}
                                </span>{' '}
                                of{' '}
                                <span className="font-mono font-semibold text-stone-900 dark:text-stone-100">
                                    {effectiveAccounts.length}
                                </span>{' '}
                                accounts
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                        <span>
                            Sites:{' '}
                            <strong className="text-stone-900 dark:text-stone-100">{summaryTotals.apiaries}</strong>
                        </span>
                        <span>
                            Hives:{' '}
                            <strong className="text-stone-900 dark:text-stone-100">{summaryTotals.hives}</strong>
                        </span>
                        <span>
                            Yield:{' '}
                            <strong className="text-emerald-700 dark:text-emerald-400">
                                {summaryTotals.harvestKg.toFixed(1)} kg
                            </strong>
                        </span>
                        <span>
                            Batches:{' '}
                            <strong className="text-amber-700 dark:text-amber-400">{summaryTotals.batches}</strong>
                        </span>
                    </div>
                </div>

                {/* Segmented Distribution Bar */}
                <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden flex">
                    {occupationCounts.farmer > 0 && (
                        <div
                            className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-500"
                            style={{ width: `${(occupationCounts.farmer / distributionDenom) * 100}%` }}
                            title={`Farmers: ${occupationCounts.farmer}`}
                        />
                    )}
                    {occupationCounts.apiarist > 0 && (
                        <div
                            className="h-full bg-amber-500 transition-all duration-500"
                            style={{ width: `${(occupationCounts.apiarist / distributionDenom) * 100}%` }}
                            title={`Apiarists: ${occupationCounts.apiarist}`}
                        />
                    )}
                    {occupationCounts.pollination > 0 && (
                        <div
                            className="h-full bg-sky-500 transition-all duration-500"
                            style={{ width: `${(occupationCounts.pollination / distributionDenom) * 100}%` }}
                            title={`Pollination: ${occupationCounts.pollination}`}
                        />
                    )}
                    {occupationCounts.unspecified > 0 && (
                        <div
                            className="h-full bg-stone-400/60 dark:bg-stone-600 transition-all duration-500"
                            style={{ width: `${(occupationCounts.unspecified / distributionDenom) * 100}%` }}
                            title={`Other / Unspecified: ${occupationCounts.unspecified}`}
                        />
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-500 dark:text-stone-400">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-500" />
                        Farmers ({Math.round((occupationCounts.farmer / distributionDenom) * 100)}%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Apiarists ({Math.round((occupationCounts.apiarist / distributionDenom) * 100)}%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-sky-500" />
                        Pollination ({Math.round((occupationCounts.pollination / distributionDenom) * 100)}%)
                    </span>
                    {occupationCounts.unspecified > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-stone-400 dark:bg-stone-500" />
                            Other ({Math.round((occupationCounts.unspecified / distributionDenom) * 100)}%)
                        </span>
                    )}
                </div>
            </div>

            {/* Search, Occupation, Verification & Sort Controls */}
            <AdminSearchToolbar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder="Search name, email, phone, farm, region..."
                filters={occupationFilterOptions}
                activeFilter={occupationFilter}
                onFilterChange={(id) => setOccupationFilter(id as OccupationFilter)}
                rightSlot={
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="inline-flex items-center rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-100/70 dark:bg-stone-900 p-0.5">
                            {(['all', 'verified', 'pending'] as const).map((vKey) => (
                                <button
                                    key={vKey}
                                    type="button"
                                    onClick={() => setVerificationFilter(vKey)}
                                    className={cn(
                                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors cursor-pointer',
                                        verificationFilter === vKey
                                            ? 'bg-emerald-600 text-white shadow-xs'
                                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100',
                                    )}
                                >
                                    {vKey}
                                </button>
                            ))}
                        </div>

                        <div className="inline-flex items-center gap-1.5">
                            <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value as SortOption)}
                                aria-label="Sort accounts"
                                className="h-9 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-2.5 text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all cursor-pointer"
                            >
                                <option value="newest">Newest joined</option>
                                <option value="yield_desc">Highest yield (kg)</option>
                                <option value="hives_desc">Most hives</option>
                                <option value="name_asc">Name A–Z</option>
                            </select>
                        </div>
                    </div>
                }
            />

            {/* Accounts Table */}
            <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-stone-50/80 dark:bg-stone-900/60 border-b border-stone-200/80 dark:border-stone-800 hover:bg-stone-50/80 dark:hover:bg-stone-900/60">
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Account &amp; Contact
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Occupation &amp; Farm
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Apiaries / Hives
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Harvest Yield
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Status
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Joined
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && effectiveAccounts.length === 0 ? (
                                Array.from({ length: 6 }).map((_, idx) => (
                                    <TableRow
                                        key={`skeleton-${idx}`}
                                        className="border-b border-stone-100 dark:border-stone-800/70 last:border-0"
                                    >
                                        <TableCell className="px-4 py-3.5">
                                            <div className="flex items-center gap-3">
                                                <div className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                <div className="space-y-1.5">
                                                    <div className="h-3.5 w-28 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                    <div className="h-3 w-36 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="space-y-1.5">
                                                <div className="h-5 w-20 rounded-full bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                <div className="h-3 w-24 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-3.5 w-14 ml-auto rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-3.5 w-16 ml-auto rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-5 w-20 rounded-full bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-3.5 w-20 ml-auto rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : filteredAccounts.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="p-0">
                                        <AdminEmptyState
                                            icon={Users}
                                            title={hasActiveFilters ? 'No matching accounts' : 'No accounts registered yet'}
                                            description={
                                                hasActiveFilters
                                                    ? 'Try adjusting your search query, occupation filter, or verification status.'
                                                    : 'Registered BeeYield farmers, apiarists, and pollination partners will appear here.'
                                            }
                                            action={
                                                hasActiveFilters ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSearchQuery('');
                                                            setOccupationFilter('all');
                                                            setVerificationFilter('all');
                                                        }}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        Reset filters
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={handleRefresh}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        <RefreshCw className="w-3.5 h-3.5" />
                                                        <span>Sync directory</span>
                                                    </button>
                                                )
                                            }
                                        />
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredAccounts.map((row) => {
                                    const { acc, linked, rawOcc, displayName, isVerified } = row;
                                    const occLabel = formatBeeYieldOccupation(rawOcc) || 'Unspecified';
                                    const initials = displayName
                                        .split(/\s+/)
                                        .map((p) => p[0])
                                        .join('')
                                        .slice(0, 2)
                                        .toUpperCase();
                                    const yieldBarPct =
                                        summaryTotals.maxYieldKg > 0 && row.totalHarvestKg > 0
                                            ? Math.max(8, Math.round((row.totalHarvestKg / summaryTotals.maxYieldKg) * 100))
                                            : 0;

                                    const handleRowClick = () => {
                                        if (!onSelectFarmer) return;
                                        onSelectFarmer(linked || buildFallbackFarmerBundle(acc));
                                    };

                                    return (
                                        <TableRow
                                            key={acc.id}
                                            onClick={handleRowClick}
                                            className={cn(
                                                'border-b border-stone-100 dark:border-stone-800/70 last:border-0 transition-colors',
                                                onSelectFarmer
                                                    ? 'hover:bg-emerald-50/50 dark:hover:bg-emerald-500/[0.06] cursor-pointer group'
                                                    : 'hover:bg-stone-50/80 dark:hover:bg-stone-900/50',
                                            )}
                                        >
                                            <TableCell className="px-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <div
                                                        className={cn(
                                                            'w-9 h-9 rounded-xl border flex items-center justify-center text-xs font-bold shrink-0 transition-transform group-hover:scale-105',
                                                            occupationAvatarStyle(rawOcc),
                                                        )}
                                                    >
                                                        {initials || 'U'}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                                                            {displayName}
                                                        </p>
                                                        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate max-w-[230px]">
                                                            {acc.email || '—'}
                                                        </p>
                                                        {acc.phone && (
                                                            <p className="text-[11px] font-mono text-stone-500 dark:text-stone-400 inline-flex items-center gap-1 mt-0.5">
                                                                <Phone className="w-2.5 h-2.5 text-emerald-600/80 dark:text-emerald-400/80" />
                                                                {acc.phone}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border',
                                                        occupationBadgeStyle(rawOcc),
                                                    )}
                                                >
                                                    {occLabel}
                                                </span>
                                                <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 truncate max-w-[190px] flex items-center gap-1">
                                                    {(acc.farm_name || acc.region) && (
                                                        <MapPin className="w-3 h-3 shrink-0 text-stone-400" />
                                                    )}
                                                    <span className="truncate">
                                                        {acc.farm_name ||
                                                            acc.region ||
                                                            (acc.heard_from ? `via ${acc.heard_from}` : '—')}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                                                    {row.apiariesCount}{' '}
                                                    <span className="font-sans font-normal text-stone-500 dark:text-stone-400">
                                                        sites
                                                    </span>
                                                </div>
                                                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                                    {row.hivesCount} hives
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                                    {row.totalHarvestKg.toFixed(1)} kg
                                                </div>
                                                {yieldBarPct > 0 && (
                                                    <div className="mt-1 ml-auto h-1.5 w-20 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                                                        <div
                                                            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-amber-500"
                                                            style={{ width: `${yieldBarPct}%` }}
                                                        />
                                                    </div>
                                                )}
                                                <div className="text-[11px] font-sans text-stone-500 dark:text-stone-400 mt-0.5">
                                                    {row.harvestsCount} harvests · {row.batchesCount} batches
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border',
                                                        getAdminStatusBadgeClass(isVerified ? 'verified' : 'pending'),
                                                    )}
                                                >
                                                    {isVerified ? (
                                                        <CheckCircle2 className="w-3 h-3" />
                                                    ) : (
                                                        <Clock className="w-3 h-3" />
                                                    )}
                                                    {isVerified ? 'Verified' : 'Pending'}
                                                </span>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right">
                                                <div className="inline-flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                                                    <span>{safeFormatDate(acc.created_at)}</span>
                                                    {onSelectFarmer && (
                                                        <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </div>

                {/* Totals Footer */}
                {filteredAccounts.length > 0 && (
                    <div className="px-4 py-2.5 bg-stone-50/70 dark:bg-stone-900/50 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span>
                            Showing{' '}
                            <strong className="text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                                {filteredAccounts.length}
                            </strong>{' '}
                            {filteredAccounts.length === 1 ? 'account' : 'accounts'}
                            {hasActiveFilters ? ` (filtered from ${effectiveAccounts.length})` : ''}
                        </span>
                        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                            <span>{summaryTotals.apiaries} sites</span>
                            <span>{summaryTotals.hives} hives</span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                {summaryTotals.harvestKg.toFixed(1)} kg total
                            </span>
                            <span>{summaryTotals.batches} batches</span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
