import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminService, PaymentTransaction } from '@/services/adminService';
import { Loader2, CreditCard, RefreshCw, TrendingUp, ShieldCheck, Wallet, Search } from "lucide-react";
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

export function PaymentsTab() {
    const [loading, setLoading] = useState(true);
    const [payments, setPayments] = useState<PaymentTransaction[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        setLoading(true);
        try {
            const [paymentsData, statsData] = await Promise.all([
                adminService.getPaymentTransactions(),
                adminService.getPaymentStats(),
            ]);
            setPayments(paymentsData || []);
            setStats(statsData);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const filteredPayments = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return payments;
        return payments.filter((p) =>
            [p.order_number, p.customer_email, p.payment_method, p.status]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q),
        );
    }, [payments, searchQuery]);

    const getStatusBadge = (status: string) => {
        const norm = String(status || 'pending').toLowerCase();
        const styles: Record<string, string> = {
            completed: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
            paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
            pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
            failed: 'bg-destructive/10 text-destructive border-destructive/30',
            refunded: 'bg-muted text-muted-foreground border-border',
        };
        return (
            <Badge variant="outline" className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-md capitalize", styles[norm] || 'bg-muted text-muted-foreground border-border')}>
                {status || 'Pending'}
            </Badge>
        );
    };

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <PageHeader
                icon={Wallet}
                label="Financials"
                title="Payment Ledger"
                subtitle="Monitor M-Pesa, Stripe card payments, settlement statuses, and transaction history."
                actions={
                    <Button variant="outline" size="sm" className={glass.btnSecondary} onClick={loadData}>
                        <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                        <span>Refresh</span>
                    </Button>
                }
            />

            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <GlassStatCard
                    label="Total Settled"
                    value={`KES ${(stats?.successful_amount_kes || 0).toLocaleString()}`}
                    icon={TrendingUp}
                    color="text-emerald-500"
                />
                <GlassStatCard
                    label="Transactions"
                    value={stats?.total_transactions ?? payments.length}
                    icon={ShieldCheck}
                    color="text-[#f59e0b]"
                    index={1}
                />
                <GlassStatCard
                    label="M-Pesa Volume"
                    value={`KES ${(stats?.amount_by_method?.mpesa || 0).toLocaleString()}`}
                    icon={Wallet}
                    color="text-emerald-600 dark:text-emerald-400"
                    index={2}
                />
                <GlassStatCard
                    label="Card / Stripe"
                    value={`KES ${(stats?.amount_by_method?.card || 0).toLocaleString()}`}
                    icon={CreditCard}
                    color="text-sky-500"
                    index={3}
                />
            </div>

            <div className={cn(glass.filterBar)}>
                <div className="relative w-full sm:max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search order #, email, method..."
                        className="h-9 pl-9 text-xs rounded-xl bg-background border-border"
                    />
                </div>
            </div>

            <div className={cn(glass.table)}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80 hover:bg-amber-500/[0.07]">
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Order Reference</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Customer</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Payment Method</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Amount (KES)</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Status</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Date &amp; Time</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && filteredPayments.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-16 text-center">
                                        <Loader2 className="h-7 w-7 animate-spin text-[#f59e0b] mx-auto" />
                                        <p className="mt-3 text-xs text-muted-foreground">Loading payment transactions...</p>
                                    </TableCell>
                                </TableRow>
                            ) : filteredPayments.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-16 text-center">
                                        <Wallet className="h-7 w-7 text-muted-foreground/30 mx-auto mb-2" />
                                        <p className="text-sm font-semibold text-foreground">No payments found</p>
                                        <p className="text-xs text-muted-foreground mt-1">Completed and pending checkout payments will appear here.</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredPayments.map((payment) => (
                                    <TableRow key={payment.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors border-b border-border/50 last:border-0">
                                        <TableCell className="px-4 py-3 font-mono text-xs font-bold text-[#f59e0b]">
                                            {payment.order_number || `PAY-${String(payment.id).slice(0, 8)}`}
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <div className="text-xs font-semibold text-foreground truncate max-w-[220px]">
                                                {payment.customer_email || 'Guest Customer'}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <span className={cn(
                                                "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold border capitalize",
                                                payment.payment_method === 'mpesa'
                                                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                                                    : "bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-300"
                                            )}>
                                                {payment.payment_method === 'mpesa' ? <Wallet className="h-3 w-3" /> : <CreditCard className="h-3 w-3" />}
                                                {payment.payment_method || 'Card'}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs font-bold text-foreground tabular-nums">
                                            KES {Number(payment.amount_kes || 0).toLocaleString()}
                                        </TableCell>
                                        <TableCell className="px-4 py-3">{getStatusBadge(payment.status)}</TableCell>
                                        <TableCell className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                            {safeFormatDateTime(payment.created_at)}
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
