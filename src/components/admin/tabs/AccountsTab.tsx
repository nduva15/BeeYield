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
} from "lucide-react";
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { cn } from '@/lib/utils';

const occupationBadgeStyle = (occ?: string | null) => {
    const norm = normalizeBeeYieldOccupation(occ);
    if (norm === 'farmer') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    if (norm === 'apiarist') return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    if (norm === 'pollination') return 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300';
    return 'border-border bg-muted/40 text-muted-foreground';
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
    const [occupationFilter, setOccupationFilter] = useState<'all' | 'farmer' | 'apiarist' | 'pollination'>('all');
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

    const occupationCounts = useMemo(() => {
        const derived = { farmer: 0, apiarist: 0, pollination: 0 };
        for (const acc of effectiveAccounts) {
            const norm = normalizeBeeYieldOccupation(acc.occupation || acc.user_role_type || acc.account_type);
            if (norm === 'farmer') derived.farmer++;
            else if (norm === 'apiarist') derived.apiarist++;
            else if (norm === 'pollination') derived.pollination++;
        }
        return {
            farmer: stats?.occupation_counts?.farmer ?? derived.farmer,
            apiarist: stats?.occupation_counts?.apiarist ?? derived.apiarist,
            pollination: stats?.occupation_counts?.pollination ?? derived.pollination,
        };
    }, [effectiveAccounts, stats]);

    const filteredAccounts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return effectiveAccounts.filter((acc) => {
            if (
                occupationFilter !== 'all' &&
                normalizeBeeYieldOccupation(acc.occupation || acc.user_role_type || acc.account_type) !==
                    occupationFilter
            ) {
                return false;
            }
            if (!q) return true;
            const hay = [
                acc.email,
                acc.full_name,
                acc.first_name,
                acc.last_name,
                acc.phone,
                acc.region,
                acc.farm_name,
                acc.heard_from,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });
    }, [effectiveAccounts, occupationFilter, searchQuery]);

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <PageHeader
                icon={Users}
                label="Identity & Accounts"
                title="User Account Registry"
                subtitle="Every registered BeeYield account linked live to occupation, apiaries, hives, harvests, and traceability batches."
                actions={
                    <Button
                        variant="outline"
                        size="sm"
                        className={glass.btnSecondary}
                        onClick={() => {
                            void loadData(false);
                            onRefreshParent?.();
                        }}
                    >
                        <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                        <span>Refresh</span>
                    </Button>
                }
            />

            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
                <GlassStatCard
                    label="Total Accounts"
                    value={stats?.total_accounts ?? effectiveAccounts.length}
                    icon={Users}
                    color="text-[#f59e0b]"
                />
                <GlassStatCard
                    label="Farmers"
                    value={occupationCounts.farmer}
                    icon={Sprout}
                    color="text-emerald-500"
                    index={1}
                />
                <GlassStatCard
                    label="Apiarists"
                    value={occupationCounts.apiarist}
                    icon={Box}
                    color="text-amber-500"
                    index={2}
                />
                <GlassStatCard
                    label="Pollination"
                    value={occupationCounts.pollination}
                    icon={Briefcase}
                    color="text-sky-500"
                    index={3}
                />
            </div>

            {/* Search & Filter Bar matching BeeYield Tools */}
            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                <div className="relative w-full sm:max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search name, email, phone, region..."
                        className="h-9 pl-9 text-xs rounded-lg bg-background border-border"
                    />
                </div>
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
                                        ? "bg-amber-500/15 border-amber-500/40 text-foreground"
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
            </div>

            <div className={cn(glass.table)}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-muted/40 border-b border-border hover:bg-muted/40">
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Account & Contact</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Occupation & Farm</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Apiaries / Hives</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Harvests & Batches</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">Joined</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && filteredAccounts.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-16 text-center">
                                        <Loader2 className="h-7 w-7 animate-spin text-[#f59e0b] mx-auto" />
                                        <p className="mt-3 text-xs font-medium text-muted-foreground">Loading account registry...</p>
                                    </TableCell>
                                </TableRow>
                            ) : filteredAccounts.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-16 text-center">
                                        <Users className="h-7 w-7 text-muted-foreground/30 mx-auto mb-2" />
                                        <p className="text-sm font-semibold text-foreground">No matching accounts</p>
                                        <p className="text-xs text-muted-foreground mt-1">Try adjusting the search or occupation filter.</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredAccounts.map((acc) => {
                                    const rawOcc = acc.occupation || acc.user_role_type;
                                    const occLabel = formatBeeYieldOccupation(rawOcc) || 'Unspecified';
                                    const displayName =
                                        acc.full_name ||
                                        [acc.first_name, acc.last_name].filter(Boolean).join(' ') ||
                                        'Member';
                                    const initials = displayName
                                        .split(/\s+/)
                                        .map((p) => p[0])
                                        .join('')
                                        .slice(0, 2)
                                        .toUpperCase();
                                    const linked = findLinkedFarmerForEntity(acc, linkedDirectory);
                                    const isVerified = String(acc.verification_status || '').toLowerCase() === 'verified';

                                    return (
                                        <TableRow
                                            key={acc.id}
                                            onClick={() => linked && onSelectFarmer?.(linked)}
                                            className={cn(
                                                "border-b border-border/60 last:border-0 transition-colors",
                                                linked && onSelectFarmer
                                                    ? "hover:bg-amber-500/5 cursor-pointer group"
                                                    : "hover:bg-muted/20",
                                            )}
                                        >
                                            <TableCell className="px-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/25 text-[#f59e0b] flex items-center justify-center text-xs font-bold shrink-0">
                                                        {initials || 'U'}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-bold text-foreground truncate group-hover:text-[#f59e0b] transition-colors">
                                                            {displayName}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground truncate max-w-[220px]">
                                                            {acc.email || '—'}
                                                        </p>
                                                        {acc.phone && (
                                                            <p className="text-[10px] font-mono text-muted-foreground/80">{acc.phone}</p>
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
                                                <div className="text-[11px] text-muted-foreground mt-1 truncate max-w-[180px]">
                                                    {acc.farm_name || acc.region || (acc.heard_from ? `via ${acc.heard_from}` : '—')}
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right tabular-nums">
                                                <div className="text-xs font-bold text-foreground">
                                                    {linked?.apiaries.length ?? (acc as any).apiaries_count ?? 0}{' '}
                                                    <span className="font-normal text-muted-foreground">sites</span>
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {linked?.hives.length ?? (acc as any).hives_count ?? 0} hives
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right tabular-nums">
                                                <div className="text-xs font-bold text-[#f59e0b]">
                                                    {Number(linked?.totalHarvestKg ?? (acc as any).total_harvest_kg ?? 0).toFixed(1)} kg
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {linked?.harvests.length ?? (acc as any).harvests_count ?? 0} harvests ·{' '}
                                                    {linked?.batches.length ?? (acc as any).batches_count ?? 0} batches
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3">
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        "text-[10px] font-semibold px-2 py-0.5 rounded-md",
                                                        isVerified
                                                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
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
                                                <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                                                    <span>{safeFormatDate(acc.created_at)}</span>
                                                    {linked && onSelectFarmer && (
                                                        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50 group-hover:text-[#f59e0b] group-hover:translate-x-0.5 transition-all" />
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
            </div>
        </div>
    );
}
