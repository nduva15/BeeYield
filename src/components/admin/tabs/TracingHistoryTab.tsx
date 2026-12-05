import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminService, TracingHistory as HistoryItem } from '@/services/adminService';
import { Loader2, QrCode, Globe, Smartphone, Monitor, Search, RefreshCw, Database, ShieldCheck } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

export function TracingHistoryTab() {
    const [loading, setLoading] = useState(true);
    const [traces, setTraces] = useState<HistoryItem[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [filters, setFilters] = useState({ days: '30' });
    const [searchQuery, setSearchQuery] = useState('');

    const loadData = React.useCallback(async () => {
        setLoading(true);
        try {
            const [tracesData, statsData] = await Promise.all([
                adminService.getHistory({ days: parseInt(filters.days, 10) }),
                adminService.getHistoryStats(parseInt(filters.days, 10)),
            ]);
            setTraces(tracesData || []);
            setStats(statsData);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    }, [filters.days]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const filteredTraces = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return traces;
        return traces.filter((t) =>
            [t.batch_code, t.honey_type, t.farmer_name, t.trace_source, t.device_type]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q),
        );
    }, [traces, searchQuery]);

    const getSourceIcon = (source: string) => {
        if (source === 'qr_scan') return <QrCode className="h-3.5 w-3.5 text-[#f59e0b]" />;
        return <Globe className="h-3.5 w-3.5 text-sky-500" />;
    };

    const getDeviceIcon = (device?: string) => {
        if (!device) return <Monitor className="h-3.5 w-3.5 text-muted-foreground" />;
        if (device.toLowerCase().includes('mobile')) return <Smartphone className="h-3.5 w-3.5 text-[#f59e0b]" />;
        return <Monitor className="h-3.5 w-3.5 text-muted-foreground" />;
    };

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <PageHeader
                icon={Search}
                label="Traceability"
                title="Tracing History"
                subtitle="Live log of customer QR jar scans and public batch verification lookups."
                actions={
                    <Button variant="outline" size="sm" className={glass.btnSecondary} onClick={loadData}>
                        <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                        <span>Refresh</span>
                    </Button>
                }
            />

            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <GlassStatCard label="Total Lookups" value={stats?.total_traces ?? traces.length} icon={Search} color="text-[#f59e0b]" />
                <GlassStatCard label="QR Scans" value={stats?.by_source?.qr_scan || 0} icon={QrCode} color="text-emerald-500" index={1} />
                <GlassStatCard label="Unique Batches" value={stats?.unique_batches || 0} icon={Database} color="text-sky-500" index={2} />
                <GlassStatCard label="Verified Scans" value={stats?.authenticated_traces || 0} icon={ShieldCheck} color="text-amber-500" index={3} />
            </div>

            <div className={cn(glass.filterBar, "flex-col sm:flex-row sm:items-center justify-between")}>
                <div className="relative w-full sm:max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search batch code, farmer, variety..."
                        className="h-9 pl-9 text-xs rounded-xl bg-background border-border"
                    />
                </div>
                <Select value={filters.days} onValueChange={(v) => setFilters({ days: v })}>
                    <SelectTrigger className="w-[150px] h-9 rounded-xl bg-background border-border text-xs font-semibold">
                        <SelectValue placeholder="Timeframe" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border">
                        <SelectItem value="7" className="text-xs">Last 7 Days</SelectItem>
                        <SelectItem value="30" className="text-xs">Last 30 Days</SelectItem>
                        <SelectItem value="90" className="text-xs">Last 3 Months</SelectItem>
                    </SelectContent>
                </Select>
            </div>

            <div className={cn(glass.table)}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80 hover:bg-amber-500/[0.07]">
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Batch Code</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Variety &amp; Producer</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Lookup Source</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Device</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Timestamp</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && filteredTraces.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="py-16 text-center">
                                        <Loader2 className="h-7 w-7 animate-spin text-[#f59e0b] mx-auto" />
                                        <p className="mt-3 text-xs text-muted-foreground">Loading tracing history...</p>
                                    </TableCell>
                                </TableRow>
                            ) : filteredTraces.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="py-16 text-center">
                                        <Search className="h-7 w-7 text-muted-foreground/30 mx-auto mb-2" />
                                        <p className="text-sm font-semibold text-foreground">No tracing events found</p>
                                        <p className="text-xs text-muted-foreground mt-1">Batch QR scans and verification lookups will appear here.</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredTraces.map((trace) => (
                                    <TableRow key={trace.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors border-b border-border/50 last:border-0">
                                        <TableCell className="px-4 py-3">
                                            <Badge variant="outline" className="font-mono text-xs font-bold bg-amber-500/10 text-[#f59e0b] border-amber-500/30 rounded-md px-2 py-0.5">
                                                {trace.batch_code}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="text-xs font-semibold text-foreground">{trace.honey_type || 'Raw Honey'}</div>
                                            <div className="text-[11px] text-muted-foreground">
                                                {trace.farmer_name || 'BeeYield Producer'}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <span className="inline-flex items-center gap-1.5 bg-muted/50 border border-border rounded-md px-2 py-0.5 text-[11px] font-medium capitalize text-foreground">
                                                {getSourceIcon(trace.trace_source)}
                                                {(trace.trace_source || 'web').replace(/_/g, ' ')}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground capitalize">
                                                {getDeviceIcon(trace.device_type)}
                                                <span>{trace.device_type || 'Web Browser'}</span>
                                                {trace.is_authenticated && (
                                                    <Badge variant="outline" className="ml-1 text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                                        Verified
                                                    </Badge>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                            {safeFormatDateTime(trace.created_at)}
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
