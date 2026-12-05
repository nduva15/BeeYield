import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { adminService, AccountRecord } from '@/services/adminService';
import { supabase } from '@/integrations/supabase/client';
import { supabaseBeeYield } from '@/lib/supabase';
import { formatBeeYieldOccupation, normalizeBeeYieldOccupation } from '@/lib/beeyieldOnboarding';
import { Loader2, Users, RefreshCw, Sprout, Box, Briefcase } from "lucide-react";
import { format } from 'date-fns';
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { cn } from '@/lib/utils';

const occupationBadgeStyle = (occ?: string | null) => {
    const norm = normalizeBeeYieldOccupation(occ);
    if (norm === 'farmer') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    if (norm === 'apiarist') return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    if (norm === 'pollination') return 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300';
    return 'border-border/60 bg-muted/40 text-muted-foreground';
};

export function AccountsTab() {
    const [loading, setLoading] = useState(true);
    const [accounts, setAccounts] = useState<AccountRecord[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [occupationFilter, setOccupationFilter] = useState<'all' | 'farmer' | 'apiarist' | 'pollination'>('all');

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

    const occupationCounts = useMemo(() => {
        const derived = { farmer: 0, apiarist: 0, pollination: 0 };
        for (const acc of accounts) {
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
    }, [accounts, stats]);

    const filteredAccounts = useMemo(() => {
        if (occupationFilter === 'all') return accounts;
        return accounts.filter(
            (acc) =>
                normalizeBeeYieldOccupation(acc.occupation || acc.user_role_type || acc.account_type) ===
                occupationFilter
        );
    }, [accounts, occupationFilter]);

    return (
        <div className="space-y-8 animate-in slide-in-from-bottom-4 duration-700">
            <PageHeader
                icon={Users}
                label="Identity"
                title="Account Registry"
                subtitle="Centralized directory of all registered users, occupations (Farmer, Apiarist, Pollination), and verification status — synced live."
                actions={
                    <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl border-border/50 hover:bg-primary/10 transition-all active:scale-95" onClick={() => void loadData(false)}>
                        <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
                    </Button>
                }
            />

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
                <GlassStatCard
                    label="Total Accounts"
                    value={stats?.total_accounts ?? accounts.length}
                    icon={Users}
                />
                <GlassStatCard
                    label="Farmers"
                    value={occupationCounts.farmer}
                    icon={Sprout}
                    color="text-emerald-500"
                />
                <GlassStatCard
                    label="Apiarists"
                    value={occupationCounts.apiarist}
                    icon={Box}
                    color="text-amber-500"
                />
                <GlassStatCard
                    label="Pollination"
                    value={occupationCounts.pollination}
                    icon={Briefcase}
                    color="text-sky-500"
                />
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {(['all', 'farmer', 'apiarist', 'pollination'] as const).map((filterKey) => (
                    <Button
                        key={filterKey}
                        type="button"
                        size="sm"
                        variant={occupationFilter === filterKey ? 'default' : 'outline'}
                        onClick={() => setOccupationFilter(filterKey)}
                        className="rounded-xl text-xs font-bold capitalize"
                    >
                        {filterKey === 'all'
                            ? `All (${accounts.length})`
                            : `${formatBeeYieldOccupation(filterKey)} (${occupationCounts[filterKey]})`}
                    </Button>
                ))}
            </div>

            <div className={cn(glass.section, "p-0 overflow-hidden")}>
                <Table>
                    <TableHeader>
                        <TableRow className="border-b border-[#F4D03F]/10 bg-muted/20">
                            <TableHead className="py-4 px-6 font-black text-[10px] tracking-widest uppercase">Identity Email</TableHead>
                            <TableHead className="py-4 px-6 font-black text-[10px] tracking-widest uppercase">Full Name</TableHead>
                            <TableHead className="py-4 px-6 font-black text-[10px] tracking-widest uppercase text-center">Occupation</TableHead>
                            <TableHead className="py-4 px-6 font-black text-[10px] tracking-widest uppercase text-center">Heard From</TableHead>
                            <TableHead className="py-4 px-6 font-black text-[10px] tracking-widest uppercase text-center">Security Status</TableHead>
                            <TableHead className="py-4 px-6 font-black text-[10px] tracking-widest uppercase text-right">Registration</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading && filteredAccounts.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={6} className="py-24 text-center">
                                    <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto opacity-50" />
                                    <p className="mt-4 font-black text-[10px] tracking-widest text-muted-foreground uppercase">Scanning user registry...</p>
                                </TableCell>
                            </TableRow>
                        ) : filteredAccounts.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={6} className="py-24 text-center">
                                    <div className="p-4 rounded-full bg-muted/50 w-fit mx-auto mb-4">
                                        <Users className="h-8 w-8 text-muted-foreground/30" />
                                    </div>
                                    <p className="font-black text-[10px] tracking-widest text-muted-foreground uppercase">No identities found in registry</p>
                                </TableCell>
                            </TableRow>
                        ) : (
                            filteredAccounts.map((acc) => {
                                const rawOcc = acc.occupation || acc.user_role_type;
                                const occLabel = formatBeeYieldOccupation(rawOcc) || 'Not set';
                                const displayName =
                                    acc.full_name ||
                                    [acc.first_name, acc.last_name].filter(Boolean).join(' ') ||
                                    'Member';
                                return (
                                    <TableRow key={acc.id} className="hover:bg-muted/10 transition-all border-b border-[#F4D03F]/10 group">
                                        <TableCell className="px-6 py-5">
                                            <span className="font-black text-[11px] tracking-tighter text-primary/90 truncate block max-w-[220px]">
                                                {acc.email}
                                            </span>
                                            {acc.phone && (
                                                <span className="text-[10px] text-muted-foreground block mt-0.5">{acc.phone}</span>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-6 py-5">
                                            <span className="font-black text-[11px] tracking-tighter uppercase block">
                                                {displayName}
                                            </span>
                                            {acc.region && (
                                                <span className="text-[10px] text-muted-foreground block mt-0.5">{acc.region}</span>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-6 py-5 text-center">
                                            <Badge
                                                variant="outline"
                                                className={cn(
                                                    "font-black text-[9px] tracking-widest px-2.5 py-0.5 rounded-lg uppercase",
                                                    occupationBadgeStyle(rawOcc)
                                                )}
                                            >
                                                {occLabel}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="px-6 py-5 text-center">
                                            <span className="text-[11px] text-muted-foreground">
                                                {acc.heard_from || '—'}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-6 py-5 text-center">
                                            <div className="flex items-center justify-center gap-2">
                                                <div className={cn("h-2 w-2 rounded-full", acc.is_active ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-muted-foreground/30")} />
                                                <span className="font-black text-[9px] uppercase tracking-widest opacity-60">
                                                    {acc.verification_status?.replace('_', ' ') || 'UNVERIFIED'}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-6 py-5 text-right">
                                            <div className="flex flex-col items-end">
                                                <span className="font-black text-[10px] tracking-tighter">
                                                    {acc.created_at ? format(new Date(acc.created_at), 'MMM dd, yyyy') : '—'}
                                                </span>
                                                <span className="font-mono text-[9px] opacity-40 tracking-widest uppercase">LIVE_SYNC</span>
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
    );
}
