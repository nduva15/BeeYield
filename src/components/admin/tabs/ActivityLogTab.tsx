import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { adminService, ActivityLog } from '@/services/adminService';
import { Loader2, Search, History, Download, FileText, CreditCard, Shield, Activity, RefreshCw } from "lucide-react";
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

export function ActivityLogTab() {
    const [loading, setLoading] = useState(true);
    const [activities, setActivities] = useState<ActivityLog[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [filters, setFilters] = useState({
        activity_type: 'all',
        days: '30',
    });
    const [stats, setStats] = useState<any>(null);

    const loadData = React.useCallback(async () => {
        setLoading(true);
        try {
            const apiFilters: any = { days: parseInt(filters.days, 10) };
            if (filters.activity_type !== 'all') {
                apiFilters.activity_type = filters.activity_type;
            }

            const [logsData, statsData] = await Promise.all([
                adminService.getActivityLogs(apiFilters),
                adminService.getActivityStats(parseInt(filters.days, 10)),
            ]);

            setActivities(logsData || []);
            setStats(statsData);
        } catch (error) {
            console.error("Failed to load activity logs:", error);
        } finally {
            setLoading(false);
        }
    }, [filters.days, filters.activity_type]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const filteredActivities = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return activities;
        return activities.filter((log) =>
            [log.activity_type, log.action, log.entity_type, log.entity_reference, log.user_name, log.user_email]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q),
        );
    }, [activities, searchQuery]);

    const getActivityIcon = (type: string) => {
        switch (type) {
            case 'trace': return <Search className="h-3.5 w-3.5 text-sky-500" />;
            case 'invoice': return <FileText className="h-3.5 w-3.5 text-amber-500" />;
            case 'payment': return <CreditCard className="h-3.5 w-3.5 text-emerald-500" />;
            case 'document': return <Download className="h-3.5 w-3.5 text-orange-500" />;
            default: return <History className="h-3.5 w-3.5 text-amber-500" />;
        }
    };

    const getActionBadge = (action: string) => {
        const styles: Record<string, string> = {
            created: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
            updated: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30',
            viewed: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
            downloaded: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30',
            generated: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30',
            deleted: 'bg-destructive/10 text-destructive border-destructive/30',
        };
        return (
            <Badge variant="outline" className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-md capitalize", styles[action] || 'bg-muted/50 text-muted-foreground border-border')}>
                {action || 'event'}
            </Badge>
        );
    };

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <PageHeader
                icon={Activity}
                label="Audit Trail"
                title="Activity Log"
                subtitle="Track administrative changes, traceability lookups, billing events, and exports."
                actions={
                    <Button variant="outline" size="sm" className={glass.btnSecondary} onClick={loadData}>
                        <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                        <span>Refresh</span>
                    </Button>
                }
            />

            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <GlassStatCard label="Total Events" value={stats?.total_activities ?? activities.length} icon={Activity} color="text-[#f59e0b]" />
                {Object.entries(stats?.by_type || {}).slice(0, 3).map(([type, count]: any, idx) => (
                    <GlassStatCard
                        key={type}
                        label={`${type.charAt(0).toUpperCase()}${type.slice(1)} Events`}
                        value={count}
                        icon={Shield}
                        color={idx === 0 ? "text-emerald-500" : idx === 1 ? "text-sky-500" : "text-amber-500"}
                        index={idx + 1}
                    />
                ))}
            </div>

            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                <div className="relative w-full sm:max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search event, user, or reference..."
                        className="h-9 pl-9 text-xs rounded-xl bg-background border-border"
                    />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Select value={filters.activity_type} onValueChange={(val) => setFilters({ ...filters, activity_type: val })}>
                        <SelectTrigger className="w-[155px] h-9 rounded-xl bg-background border-border text-xs font-semibold">
                            <SelectValue placeholder="All Categories" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border">
                            <SelectItem value="all" className="text-xs">All Categories</SelectItem>
                            <SelectItem value="trace" className="text-xs">Traceability</SelectItem>
                            <SelectItem value="payment" className="text-xs">Payments</SelectItem>
                            <SelectItem value="invoice" className="text-xs">Invoices</SelectItem>
                            <SelectItem value="document" className="text-xs">Documents</SelectItem>
                            <SelectItem value="export" className="text-xs">Exports</SelectItem>
                            <SelectItem value="account" className="text-xs">Accounts</SelectItem>
                        </SelectContent>
                    </Select>

                    <Select value={filters.days} onValueChange={(val) => setFilters({ ...filters, days: val })}>
                        <SelectTrigger className="w-[130px] h-9 rounded-xl bg-background border-border text-xs font-semibold">
                            <SelectValue placeholder="Timeframe" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border">
                            <SelectItem value="1" className="text-xs">Today</SelectItem>
                            <SelectItem value="7" className="text-xs">Last 7 Days</SelectItem>
                            <SelectItem value="30" className="text-xs">Last 30 Days</SelectItem>
                            <SelectItem value="90" className="text-xs">Last 90 Days</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>

            <div className={cn(glass.table)}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80 hover:bg-amber-500/[0.07]">
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Category</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Action</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Record &amp; Reference</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Performed By</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Date &amp; Time</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && filteredActivities.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="py-16 text-center">
                                        <Loader2 className="h-7 w-7 animate-spin text-[#f59e0b] mx-auto" />
                                        <p className="mt-3 text-xs text-muted-foreground">Loading activity log...</p>
                                    </TableCell>
                                </TableRow>
                            ) : filteredActivities.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="py-16 text-center">
                                        <Shield className="h-7 w-7 text-muted-foreground/30 mx-auto mb-2" />
                                        <p className="text-sm font-semibold text-foreground">No activity recorded</p>
                                        <p className="text-xs text-muted-foreground mt-1">Administrative events for this timeframe will appear here.</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredActivities.map((log) => (
                                    <TableRow key={log.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors border-b border-border/50 last:border-0">
                                        <TableCell className="px-4 py-3">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-7 h-7 rounded-lg bg-muted/60 border border-border flex items-center justify-center shrink-0">
                                                    {getActivityIcon(log.activity_type)}
                                                </div>
                                                <span className="text-xs font-semibold text-foreground capitalize">{log.activity_type}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">{getActionBadge(log.action)}</TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="text-xs font-semibold text-foreground capitalize">{log.entity_type || 'Record'}</div>
                                            <div className="text-[11px] font-mono text-muted-foreground truncate max-w-[200px]">
                                                {log.entity_reference || '—'}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="text-xs font-semibold text-foreground">{log.user_name || 'System'}</div>
                                            {log.user_email && (
                                                <div className="text-[11px] text-muted-foreground truncate max-w-[180px]">{log.user_email}</div>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                            {safeFormatDateTime(log.created_at)}
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            </div>
        </div>
    );
}
