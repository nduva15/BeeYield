import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
    Loader2,
    Users,
    RefreshCw,
    Sprout,
    Box,
    Briefcase,
    Search,
    ChevronRight,
    CheckCircle2,
    Clock,
    Download,
    X,
    MapPin,
    Phone,
    ArrowUpDown,
    ShieldCheck,
} from "lucide-react";
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { cn } from '@/lib/utils';

type OccupationFilter = 'all' | 'farmer' | 'apiarist' | 'pollination';
type VerificationFilter = 'all' | 'verified' | 'pending';
type SortOption = 'newest' | 'yield_desc' | 'hives_desc' | 'name_asc';

const occupationBadgeStyle = (occ?: string | null) => {
    const norm = normalizeBeeYieldOccupation(occ);
    if (norm === 'farmer') return 'border-[#1B9157]/30 bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300';
    if (norm === 'apiarist') return 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    if (norm === 'pollination') return 'border-teal-500/35 bg-teal-500/10 text-teal-700 dark:text-teal-300';
    return 'border-border bg-muted/50 text-muted-foreground';
};

const occupationAvatarStyle = (occ?: string | null) => {
    const norm = normalizeBeeYieldOccupation(occ);
    if (norm === 'farmer') return 'bg-[#1B9157]/12 border-[#1B9157]/30 text-[#1B9157] dark:text-emerald-300';
    if (norm === 'apiarist') return 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300';
    if (norm === 'pollination') return 'bg-teal-500/12 border-teal-500/30 text-teal-700 dark:text-teal-300';
    return 'bg-muted/60 border-border text-muted-foreground';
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
    const [accounts, setAccounts] = useState<AccountRecord[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [occupationFilter, setOccupationFilter] = useState<OccupationFilter>('all');
    const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>('all');
    const [sortBy, setSortBy] = useState<SortOption>('newest');
    const [searchQuery, setSearchQuery] = useState('');

    const loadData = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const [accountsData, statsData] = await Promise.all([
                adminService.getAccountRegistry().catch(() => []),
                adminService.getAccountStats().catch(() => null),
            ]);
            setAccounts(Array.isArray(accountsData) ? accountsData : []);
            setStats(statsData);
        } catch (error) {
            console.error(error);
        } finally {
            if (!silent) setLoading(false);
        }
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
                        }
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
            farmer: stats?.occupation_counts?.farmer ?? derived.farmer,
            apiarist: stats?.occupation_counts?.apiarist ?? derived.apiarist,
            pollination: stats?.occupation_counts?.pollination ?? derived.pollination,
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

    const totalAccountCount = stats?.total_accounts ?? effectiveAccounts.length;
    const distributionDenom = Math.max(
        1,
        occupationCounts.farmer + occupationCounts.apiarist + occupationCounts.pollination + occupationCounts.unspecified,
    );
    const verifiedPct = effectiveAccounts.length > 0
        ? Math.round((occupationCounts.verified / effectiveAccounts.length) * 100)
        : 0;

    const handleExportCsv = useCallback(() => {
        const headers = [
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
        ];
        const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
        const rows = filteredAccounts.map((r) => [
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
        ]);
        const csv = [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `beeyield-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    }, [filteredAccounts]);

    const hasActiveFilters = Boolean(searchQuery.trim()) || occupationFilter !== 'all' || verificationFilter !== 'all';

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <PageHeader
                icon={Users}
                label="Identity & Accounts"
                title="User Account Registry"
                subtitle="Live BeeYield member directory linked to occupation, apiaries, hives, harvests, and traceability batches."
                actions={
                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            className={glass.btnSecondary}
                            onClick={handleExportCsv}
                            disabled={filteredAccounts.length === 0}
                        >
                            <Download className="h-3.5 w-3.5 text-[#1B9157]" />
                            <span className="hidden sm:inline">Export CSV</span>
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            className={glass.btnSecondary}
                            onClick={() => {
                                void loadData(false);
                                onRefreshParent?.();
                            }}
                        >
                            <RefreshCw className={cn("h-3.5 w-3.5 text-[#1B9157]", loading && "animate-spin")} />
                            <span>Refresh</span>
                        </Button>
                    </div>
                }
            />

            {/* KPI Strip */}
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
                <GlassStatCard
                    label="Total Accounts"
                    value={totalAccountCount}
                    icon={Users}
                    color="text-[#1B9157]"
                    sub={`${verifiedPct}% verified`}
                />
                <GlassStatCard
                    label="Farmers"
                    value={occupationCounts.farmer}
                    icon={Sprout}
                    color="text-emerald-600"
                    index={1}
                />
                <GlassStatCard
                    label="Apiarists"
                    value={occupationCounts.apiarist}
                    icon={Box}
                    color="text-amber-600"
                    index={2}
                />
                <GlassStatCard
                    label="Pollination"
                    value={occupationCounts.pollination}
                    icon={Briefcase}
                    color="text-teal-600"
                    index={3}
                />
            </div>

            {/* BeeYield Portfolio & Occupation Distribution Strip */}
            <div className={cn(glass.section, "p-4 space-y-3")}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#1B9157]/12 text-[#1B9157]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                        </span>
                        <div>
                            <p className="text-xs font-bold text-foreground">Network Mix &amp; Active Footprint</p>
                            <p className="text-[11px] text-muted-foreground">
                                Showing <span className="font-mono font-semibold text-foreground">{filteredAccounts.length}</span> of{' '}
                                <span className="font-mono font-semibold text-foreground">{effectiveAccounts.length}</span> accounts
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums">
                        <span className="text-muted-foreground">
                            Sites: <strong className="text-foreground">{summaryTotals.apiaries}</strong>
                        </span>
                        <span className="text-muted-foreground">
                            Hives: <strong className="text-foreground">{summaryTotals.hives}</strong>
                        </span>
                        <span className="text-muted-foreground">
                            Yield: <strong className="text-[#1B9157]">{summaryTotals.harvestKg.toFixed(1)} kg</strong>
                        </span>
                        <span className="text-muted-foreground">
                            Batches: <strong className="text-amber-600 dark:text-amber-400">{summaryTotals.batches}</strong>
                        </span>
                    </div>
                </div>

                {/* Segmented Distribution Bar */}
                <div className="h-2 w-full rounded-full bg-muted/60 overflow-hidden flex">
                    {occupationCounts.farmer > 0 && (
                        <div
                            className="h-full bg-[#1B9157] transition-all duration-500"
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
                            className="h-full bg-teal-500 transition-all duration-500"
                            style={{ width: `${(occupationCounts.pollination / distributionDenom) * 100}%` }}
                            title={`Pollination: ${occupationCounts.pollination}`}
                        />
                    )}
                    {occupationCounts.unspecified > 0 && (
                        <div
                            className="h-full bg-stone-400/50 transition-all duration-500"
                            style={{ width: `${(occupationCounts.unspecified / distributionDenom) * 100}%` }}
                            title={`Other / Unspecified: ${occupationCounts.unspecified}`}
                        />
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#1B9157]" />
                        Farmers ({Math.round((occupationCounts.farmer / distributionDenom) * 100)}%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Apiarists ({Math.round((occupationCounts.apiarist / distributionDenom) * 100)}%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-teal-500" />
                        Pollination ({Math.round((occupationCounts.pollination / distributionDenom) * 100)}%)
                    </span>
                    {occupationCounts.unspecified > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-stone-400/70" />
                            Other ({Math.round((occupationCounts.unspecified / distributionDenom) * 100)}%)
                        </span>
                    )}
                </div>
            </div>

            {/* Search, Filter & Sort Controls */}
            <div className={cn(glass.filterBar, "flex-col lg:flex-row lg:items-center justify-between gap-3")}>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
                    <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search name, email, phone, region..."
                            className="h-9 pl-9 pr-8 text-xs rounded-lg bg-background border-border focus-visible:ring-[#1B9157]/40"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label="Clear search"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    <div className="inline-flex items-center rounded-lg border border-border bg-muted/30 p-0.5 self-start">
                        {(['all', 'verified', 'pending'] as const).map((vKey) => (
                            <button
                                key={vKey}
                                type="button"
                                onClick={() => setVerificationFilter(vKey)}
                                className={cn(
                                    "px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize transition-colors",
                                    verificationFilter === vKey
                                        ? "bg-[#1B9157] text-white shadow-xs"
                                        : "text-muted-foreground hover:text-foreground",
                                )}
                            >
                                {vKey}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 w-full lg:w-auto">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {(['all', 'farmer', 'apiarist', 'pollination'] as const).map((filterKey) => {
                            const active = occupationFilter === filterKey;
                            return (
                                <button
                                    key={filterKey}
                                    type="button"
                                    onClick={() => setOccupationFilter(filterKey)}
                                    className={cn(
                                        "px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all border",
                                        active
                                            ? "bg-[#1B9157]/12 border-[#1B9157]/40 text-[#1B9157] dark:text-emerald-300"
                                            : "bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/60",
                                    )}
                                >
                                    {filterKey === 'all'
                                        ? `All (${effectiveAccounts.length})`
                                        : `${formatBeeYieldOccupation(filterKey)} (${occupationCounts[filterKey]})`}
                                </button>
                            );
                        })}
                    </div>

                    <div className="inline-flex items-center gap-1.5 text-xs">
                        <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as SortOption)}
                            aria-label="Sort accounts"
                            className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-[#1B9157]/40"
                        >
                            <option value="newest">Newest joined</option>
                            <option value="yield_desc">Highest yield (kg)</option>
                            <option value="hives_desc">Most hives</option>
                            <option value="name_asc">Name A–Z</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Accounts Table */}
            <div className={cn(glass.table)}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-muted/40 border-b border-border hover:bg-muted/40">
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Account &amp; Contact</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Occupation &amp; Farm</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Apiaries / Hives</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Harvest Yield</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Joined</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && filteredAccounts.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-16 text-center">
                                        <Loader2 className="h-7 w-7 animate-spin text-[#1B9157] mx-auto" />
                                        <p className="mt-3 text-xs font-medium text-muted-foreground">Loading BeeYield account registry...</p>
                                    </TableCell>
                                </TableRow>
                            ) : filteredAccounts.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-16 text-center">
                                        <Users className="h-7 w-7 text-muted-foreground/30 mx-auto mb-2" />
                                        <p className="text-sm font-semibold text-foreground">No matching accounts</p>
                                        <p className="text-xs text-muted-foreground mt-1">
                                            Try adjusting your search or filter selections.
                                        </p>
                                        {hasActiveFilters && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="mt-3 h-8 text-xs"
                                                onClick={() => {
                                                    setSearchQuery('');
                                                    setOccupationFilter('all');
                                                    setVerificationFilter('all');
                                                }}
                                            >
                                                Reset filters
                                            </Button>
                                        )}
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
                                                "border-b border-border/60 last:border-0 transition-colors",
                                                onSelectFarmer
                                                    ? "hover:bg-[#1B9157]/[0.05] cursor-pointer group"
                                                    : "hover:bg-muted/20",
                                            )}
                                        >
                                            <TableCell className="px-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <div
                                                        className={cn(
                                                            "w-9 h-9 rounded-xl border flex items-center justify-center text-xs font-extrabold shrink-0 transition-transform group-hover:scale-105",
                                                            occupationAvatarStyle(rawOcc),
                                                        )}
                                                    >
                                                        {initials || 'U'}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-bold text-foreground truncate group-hover:text-[#1B9157] transition-colors">
                                                            {displayName}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground truncate max-w-[230px]">
                                                            {acc.email || '—'}
                                                        </p>
                                                        {acc.phone && (
                                                            <p className="text-[10px] font-mono text-muted-foreground/80 inline-flex items-center gap-1 mt-0.5">
                                                                <Phone className="w-2.5 h-2.5 text-[#1B9157]/70" />
                                                                {acc.phone}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3">
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        "text-[10px] font-semibold px-2 py-0.5 rounded-md",
                                                        occupationBadgeStyle(rawOcc),
                                                    )}
                                                >
                                                    {occLabel}
                                                </Badge>
                                                <div className="text-[11px] text-muted-foreground mt-1 truncate max-w-[190px] flex items-center gap-1">
                                                    {(acc.farm_name || acc.region) && (
                                                        <MapPin className="w-3 h-3 shrink-0 text-muted-foreground/60" />
                                                    )}
                                                    <span className="truncate">
                                                        {acc.farm_name || acc.region || (acc.heard_from ? `via ${acc.heard_from}` : '—')}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                <div className="text-xs font-bold text-foreground">
                                                    {row.apiariesCount}{' '}
                                                    <span className="font-sans font-normal text-muted-foreground">sites</span>
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {row.hivesCount} hives
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right font-mono tabular-nums">
                                                <div className="text-xs font-bold text-[#1B9157] dark:text-emerald-400">
                                                    {row.totalHarvestKg.toFixed(1)} kg
                                                </div>
                                                {yieldBarPct > 0 && (
                                                    <div className="mt-1 ml-auto h-1.5 w-20 rounded-full bg-muted overflow-hidden">
                                                        <div
                                                            className="h-full rounded-full bg-gradient-to-r from-[#1B9157] to-amber-500"
                                                            style={{ width: `${yieldBarPct}%` }}
                                                        />
                                                    </div>
                                                )}
                                                <div className="text-[10px] font-sans text-muted-foreground mt-0.5">
                                                    {row.harvestsCount} harvests · {row.batchesCount} batches
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3">
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        "text-[10px] font-semibold px-2 py-0.5 rounded-md",
                                                        isVerified
                                                            ? "bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300 border-[#1B9157]/30"
                                                            : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
                                                    )}
                                                >
                                                    {isVerified ? (
                                                        <CheckCircle2 className="w-3 h-3 mr-1" />
                                                    ) : (
                                                        <Clock className="w-3 h-3 mr-1" />
                                                    )}
                                                    {isVerified ? 'Verified' : 'Pending'}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right">
                                                <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground font-mono tabular-nums">
                                                    <span>{safeFormatDate(acc.created_at)}</span>
                                                    {onSelectFarmer && (
                                                        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50 group-hover:text-[#1B9157] group-hover:translate-x-0.5 transition-all" />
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
                    <div className="px-4 py-2.5 bg-muted/30 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>
                            Showing <strong className="text-foreground font-mono">{filteredAccounts.length}</strong>{' '}
                            {filteredAccounts.length === 1 ? 'account' : 'accounts'}
                            {hasActiveFilters ? ` (filtered from ${effectiveAccounts.length})` : ''}
                        </span>
                        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                            <span>{summaryTotals.apiaries} sites</span>
                            <span>{summaryTotals.hives} hives</span>
                            <span className="text-[#1B9157] dark:text-emerald-400 font-semibold">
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
