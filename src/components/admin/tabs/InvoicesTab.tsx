import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminService, InvoiceRecord } from '@/services/adminService';
import { Loader2, FileText, Download, RefreshCw, Receipt, TrendingUp, AlertCircle, CheckCircle2, Search } from "lucide-react";
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { safeFormatDate } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

export function InvoicesTab() {
    const [loading, setLoading] = useState(true);
    const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        setLoading(true);
        try {
            const [invoicesData, statsData] = await Promise.all([
                adminService.getInvoiceRegistry(),
                adminService.getInvoiceStats(),
            ]);
            setInvoices(invoicesData || []);
            setStats(statsData);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const filteredInvoices = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return invoices;
        return invoices.filter((inv) =>
            [inv.invoice_number, inv.order_number, inv.customer_email, inv.status]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q),
        );
    }, [invoices, searchQuery]);

    const getStatusBadge = (status: string) => {
        const norm = String(status || 'unpaid').toLowerCase();
        const styles: Record<string, string> = {
            paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
            unpaid: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
            overdue: 'bg-destructive/10 text-destructive border-destructive/30',
            cancelled: 'bg-muted text-muted-foreground border-border',
        };
        return (
            <Badge variant="outline" className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-md capitalize", styles[norm] || 'bg-muted text-muted-foreground border-border')}>
                {status || 'Unpaid'}
            </Badge>
        );
    };

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <PageHeader
                icon={Receipt}
                label="Billing"
                title="Invoices"
                subtitle="Customer invoices, billing records, and settlement status."
                actions={
                    <Button variant="outline" size="sm" className={glass.btnSecondary} onClick={loadData}>
                        <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                        <span>Refresh</span>
                    </Button>
                }
            />

            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <GlassStatCard label="Total Billed" value={`KES ${(stats?.total_amount_kes || 0).toLocaleString()}`} icon={TrendingUp} color="text-[#f59e0b]" />
                <GlassStatCard label="Paid" value={`KES ${(stats?.paid_amount_kes || 0).toLocaleString()}`} icon={CheckCircle2} color="text-emerald-500" index={1} />
                <GlassStatCard label="Outstanding" value={`KES ${(stats?.unpaid_amount_kes || 0).toLocaleString()}`} icon={AlertCircle} color="text-orange-500" index={2} />
                <GlassStatCard label="Total Invoices" value={stats?.total_invoices ?? invoices.length} icon={FileText} color="text-sky-500" index={3} />
            </div>

            <div className={cn(glass.filterBar)}>
                <div className="relative w-full sm:max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search invoice #, order #, email..."
                        className="h-9 pl-9 text-xs rounded-xl bg-background border-border"
                    />
                </div>
            </div>

            <div className={cn(glass.table)}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80 hover:bg-amber-500/[0.07]">
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Invoice #</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Order Ref</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Customer Email</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Amount (KES)</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Issued</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Download</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && filteredInvoices.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={7} className="py-16 text-center">
                                        <Loader2 className="h-7 w-7 animate-spin text-[#f59e0b] mx-auto" />
                                        <p className="mt-3 text-xs text-muted-foreground">Loading invoices...</p>
                                    </TableCell>
                                </TableRow>
                            ) : filteredInvoices.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={7} className="py-16 text-center">
                                        <Receipt className="h-7 w-7 text-muted-foreground/30 mx-auto mb-2" />
                                        <p className="text-sm font-semibold text-foreground">No invoices found</p>
                                        <p className="text-xs text-muted-foreground mt-1">Generated customer invoices will appear here.</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredInvoices.map((inv) => (
                                    <TableRow key={inv.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors border-b border-border/50 last:border-0">
                                        <TableCell className="px-4 py-3 font-mono text-xs font-bold text-[#f59e0b]">
                                            {inv.invoice_number}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 font-mono text-xs text-muted-foreground">
                                            {inv.order_number || '—'}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-xs font-medium text-foreground truncate max-w-[220px]">
                                            {inv.customer_email || 'Guest Customer'}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs font-bold text-foreground tabular-nums">
                                            KES {Number(inv.total_kes || 0).toLocaleString()}
                                        </TableCell>
                                        <TableCell className="px-4 py-3">{getStatusBadge(inv.status)}</TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                            {safeFormatDate(inv.created_at)}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right">
                                            <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg border-border hover:bg-amber-500/10 hover:text-[#f59e0b]" title="Download Invoice">
                                                <Download className="h-3.5 w-3.5" />
                                            </Button>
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
