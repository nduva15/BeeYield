import { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { adminService, PaymentTransaction } from '@/services/adminService';
import {
    AlertCircle,
    CreditCard,
    Download,
    Receipt,
    RefreshCw,
    Smartphone,
    TrendingUp,
    Wallet,
} from 'lucide-react';
import {
    ADMIN_CARD_CLASS,
    ADMIN_SECONDARY_BTN_CLASS,
    AdminEmptyState,
    AdminKpiCard,
    AdminSearchToolbar,
    AdminSectionHeader,
    downloadCsvFile,
    getAdminStatusBadgeClass,
} from '@/components/admin/AdminUiPrimitives';
import { safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

type PaymentFilter = 'all' | 'mpesa' | 'card' | 'completed' | 'pending';

interface PaymentRecord extends PaymentTransaction {
    customer_name?: string;
    customer_phone?: string;
    transaction_id?: string;
    mpesa_receipt_number?: string;
    reference?: string;
    payment_reference?: string;
}

interface PaymentStatsResponse {
    total_transactions?: number;
    total_amount_kes?: number;
    successful_amount_kes?: number;
    average_transaction_kes?: number;
    by_method?: Record<string, number>;
    amount_by_method?: Record<string, number>;
    by_status?: Record<string, number>;
}

const SETTLED_STATUSES = new Set(['completed', 'paid', 'settled', 'success', 'succeeded']);

function normalizeMethod(method?: string): 'mpesa' | 'card' | 'other' {
    const m = String(method || '').toLowerCase().trim();
    if (m.includes('mpesa') || m.includes('m-pesa') || m.includes('mobile')) return 'mpesa';
    if (m.includes('card') || m.includes('stripe') || m.includes('visa') || m.includes('mastercard')) {
        return 'card';
    }
    return 'other';
}

function formatMethodLabel(method?: string): string {
    const m = String(method || '').trim();
    if (!m) return 'Card';
    const norm = m.toLowerCase();
    if (norm === 'mpesa' || norm === 'm-pesa') return 'M-Pesa';
    if (norm === 'bank_transfer') return 'Bank Transfer';
    return m.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatKes(amount: number): string {
    return `KES ${Math.round(Number(amount || 0)).toLocaleString()}`;
}

export function PaymentsTab() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [payments, setPayments] = useState<PaymentRecord[]>([]);
    const [apiStats, setApiStats] = useState<PaymentStatsResponse | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState<PaymentFilter>('all');

    const loadData = useCallback(async (showToast = false) => {
        setLoading(true);
        setError(null);
        try {
            const [paymentsRes, statsRes] = await Promise.allSettled([
                adminService.getPaymentTransactions(),
                adminService.getPaymentStats(),
            ]);

            if (paymentsRes.status === 'fulfilled') {
                setPayments(Array.isArray(paymentsRes.value) ? (paymentsRes.value as PaymentRecord[]) : []);
            } else {
                console.error('Failed to load payment transactions:', paymentsRes.reason);
                setError('Unable to sync payment transactions from the server.');
            }

            if (statsRes.status === 'fulfilled' && statsRes.value && typeof statsRes.value === 'object') {
                setApiStats(statsRes.value as PaymentStatsResponse);
            } else {
                // Gracefully fall back to deriving stats from loaded transactions
                setApiStats(null);
            }

            if (showToast && paymentsRes.status === 'fulfilled') {
                toast.success('Payment ledger synced');
            }
        } catch (err) {
            console.error('Unexpected error loading payments:', err);
            setError('Unable to sync payment transactions from the server.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadData(false);
    }, [loadData]);

    const derived = useMemo(() => {
        let settledAmount = 0;
        let totalAmount = 0;
        let mpesaAmount = 0;
        let cardAmount = 0;
        let mpesaCount = 0;
        let cardCount = 0;
        let completedCount = 0;
        let pendingCount = 0;
        let failedCount = 0;

        for (const p of payments) {
            const amt = Number(p.amount_kes || 0) || 0;
            const status = String(p.status || 'pending').toLowerCase().trim();
            const methodKind = normalizeMethod(p.payment_method);

            totalAmount += amt;
            if (SETTLED_STATUSES.has(status)) {
                settledAmount += amt;
                completedCount += 1;
            } else if (status === 'pending' || status === 'processing') {
                pendingCount += 1;
            } else if (status === 'failed' || status === 'cancelled' || status === 'canceled') {
                failedCount += 1;
            }

            if (methodKind === 'mpesa') {
                mpesaAmount += amt;
                mpesaCount += 1;
            } else if (methodKind === 'card') {
                cardAmount += amt;
                cardCount += 1;
            }
        }

        return {
            totalTransactions: payments.length,
            totalAmount,
            settledAmount,
            averageKes: payments.length > 0 ? totalAmount / payments.length : 0,
            mpesaAmount,
            cardAmount,
            mpesaCount,
            cardCount,
            completedCount,
            pendingCount,
            failedCount,
        };
    }, [payments]);

    // Prefer live stats when available and non-empty, otherwise seamlessly use derived live totals
    const summary = useMemo(() => {
        const hasApiStats = Boolean(apiStats && typeof apiStats.total_transactions === 'number');
        const mpesaApiAmount =
            (apiStats?.amount_by_method?.mpesa ?? 0) + (apiStats?.amount_by_method?.['m-pesa'] ?? 0);
        const cardApiAmount =
            (apiStats?.amount_by_method?.card ?? 0) + (apiStats?.amount_by_method?.stripe ?? 0);

        return {
            settledAmount:
                hasApiStats && typeof apiStats?.successful_amount_kes === 'number'
                    ? apiStats.successful_amount_kes
                    : derived.settledAmount,
            totalTransactions:
                hasApiStats && typeof apiStats?.total_transactions === 'number'
                    ? apiStats.total_transactions
                    : derived.totalTransactions,
            mpesaAmount:
                hasApiStats && apiStats?.amount_by_method
                    ? mpesaApiAmount || derived.mpesaAmount
                    : derived.mpesaAmount,
            cardAmount:
                hasApiStats && apiStats?.amount_by_method
                    ? cardApiAmount || derived.cardAmount
                    : derived.cardAmount,
            averageKes:
                hasApiStats && typeof apiStats?.average_transaction_kes === 'number'
                    ? apiStats.average_transaction_kes
                    : derived.averageKes,
        };
    }, [apiStats, derived]);

    const filteredPayments = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return payments.filter((p) => {
            const status = String(p.status || 'pending').toLowerCase().trim();
            const methodKind = normalizeMethod(p.payment_method);

            if (activeFilter === 'mpesa' && methodKind !== 'mpesa') return false;
            if (activeFilter === 'card' && methodKind !== 'card') return false;
            if (activeFilter === 'completed' && !SETTLED_STATUSES.has(status)) return false;
            if (activeFilter === 'pending' && status !== 'pending' && status !== 'processing') {
                return false;
            }

            if (!q) return true;
            const haystack = [
                p.order_number,
                p.customer_email,
                p.customer_name,
                p.customer_phone,
                p.payment_method,
                p.transaction_id,
                p.mpesa_receipt_number,
                p.reference,
                p.payment_reference,
                p.status,
                p.id,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [payments, searchQuery, activeFilter]);

    const filterOptions = useMemo(
        () => [
            { id: 'all', label: 'All', count: payments.length },
            { id: 'mpesa', label: 'M-Pesa', count: derived.mpesaCount },
            { id: 'card', label: 'Card', count: derived.cardCount },
            { id: 'completed', label: 'Completed', count: derived.completedCount },
            { id: 'pending', label: 'Pending', count: derived.pendingCount },
        ],
        [payments.length, derived],
    );

    const handleExportCsv = () => {
        if (filteredPayments.length === 0) {
            toast.info('No payment records to export');
            return;
        }
        const dateTag = new Date().toISOString().slice(0, 10);
        downloadCsvFile(
            `beeyield-payments-${dateTag}.csv`,
            [
                'Order Number',
                'Reference',
                'Customer Email',
                'Payment Method',
                'Amount (KES)',
                'Status',
                'Date',
            ],
            filteredPayments.map((p) => [
                p.order_number || `PAY-${String(p.id).slice(0, 8)}`,
                p.mpesa_receipt_number || p.transaction_id || p.reference || p.payment_reference || '',
                p.customer_email || '',
                formatMethodLabel(p.payment_method),
                Number(p.amount_kes || 0),
                p.status || 'pending',
                p.created_at || '',
            ]),
        );
        toast.success(`Exported ${filteredPayments.length} payment records`);
    };

    const hasActiveFilters = Boolean(searchQuery.trim()) || activeFilter !== 'all';

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            <AdminSectionHeader
                icon={Wallet}
                title="Payments"
                subtitle="Live M-Pesa, card, and checkout payment ledger with settlement monitoring."
                badge={payments.length}
                onRefresh={() => void loadData(true)}
                refreshing={loading}
                actions={
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredPayments.length === 0}
                        className={ADMIN_SECONDARY_BTN_CLASS}
                    >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export CSV</span>
                    </button>
                }
            />

            {error && (
                <div
                    className={cn(
                        ADMIN_CARD_CLASS,
                        'p-4 border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                    )}
                >
                    <div className="flex items-start gap-3">
                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div>
                            <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                                Failed to sync payments
                            </p>
                            <p className="text-xs text-rose-700/80 dark:text-rose-300/80 mt-0.5">
                                {error}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => void loadData(true)}
                        disabled={loading}
                        className={ADMIN_SECONDARY_BTN_CLASS}
                    >
                        <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                        <span>Sync</span>
                    </button>
                </div>
            )}

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                <AdminKpiCard
                    label="Total Settled"
                    value={formatKes(summary.settledAmount)}
                    hint={`${derived.completedCount} completed · Avg ${formatKes(summary.averageKes)}`}
                    icon={TrendingUp}
                    tone="emerald"
                    onClick={() => setActiveFilter('completed')}
                />
                <AdminKpiCard
                    label="Transactions"
                    value={summary.totalTransactions.toLocaleString()}
                    hint={`${derived.pendingCount} pending${derived.failedCount > 0 ? ` · ${derived.failedCount} failed` : ''}`}
                    icon={Receipt}
                    tone="neutral"
                    onClick={() => setActiveFilter('all')}
                />
                <AdminKpiCard
                    label="M-Pesa Volume"
                    value={formatKes(summary.mpesaAmount)}
                    hint={`${derived.mpesaCount} M-Pesa transactions`}
                    icon={Smartphone}
                    tone="amber"
                    onClick={() => setActiveFilter('mpesa')}
                />
                <AdminKpiCard
                    label="Card / Stripe"
                    value={formatKes(summary.cardAmount)}
                    hint={`${derived.cardCount} card transactions`}
                    icon={CreditCard}
                    tone="sky"
                    onClick={() => setActiveFilter('card')}
                />
            </div>

            <AdminSearchToolbar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder="Search by order #, email, or reference..."
                filters={filterOptions}
                activeFilter={activeFilter}
                onFilterChange={(id) => setActiveFilter(id as PaymentFilter)}
                rightSlot={
                    <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums px-1">
                        Showing {filteredPayments.length} of {payments.length}
                    </span>
                }
            />

            <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-stone-50/90 dark:bg-stone-900/60 border-b border-stone-200/80 dark:border-stone-800 hover:bg-stone-50/90 dark:hover:bg-stone-900/60">
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Order &amp; Reference
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Customer
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Method
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Amount (KES)
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Status
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Date &amp; Time
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && payments.length === 0 ? (
                                Array.from({ length: 5 }).map((_, idx) => (
                                    <TableRow
                                        key={`payment-skeleton-${idx}`}
                                        className="border-b border-stone-100 dark:border-stone-800/70"
                                    >
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-4 w-28 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-4 w-40 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-6 w-20 rounded-full bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-4 w-20 ml-auto rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-6 w-20 rounded-full bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-4 w-28 ml-auto rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : filteredPayments.length === 0 ? (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell colSpan={6} className="p-0">
                                        <AdminEmptyState
                                            icon={Wallet}
                                            title={
                                                hasActiveFilters
                                                    ? 'No matching payments'
                                                    : 'No payment transactions yet'
                                            }
                                            description={
                                                hasActiveFilters
                                                    ? 'Try clearing your search query or switching the active filter.'
                                                    : 'Completed and pending M-Pesa or card payments will appear here automatically.'
                                            }
                                            action={
                                                hasActiveFilters ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSearchQuery('');
                                                            setActiveFilter('all');
                                                        }}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        Clear filters
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => void loadData(true)}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        <RefreshCw className="w-3.5 h-3.5" />
                                                        <span>Sync</span>
                                                    </button>
                                                )
                                            }
                                        />
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredPayments.map((payment) => {
                                    const methodKind = normalizeMethod(payment.payment_method);
                                    const refCode =
                                        payment.mpesa_receipt_number ||
                                        payment.transaction_id ||
                                        payment.reference ||
                                        payment.payment_reference;

                                    return (
                                        <TableRow
                                            key={payment.id}
                                            className="border-b border-stone-100 dark:border-stone-800/70 last:border-0 hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors"
                                        >
                                            <TableCell className="px-4 py-3.5">
                                                <div className="font-mono text-xs font-semibold text-stone-900 dark:text-stone-100">
                                                    {payment.order_number ||
                                                        `PAY-${String(payment.id).slice(0, 8).toUpperCase()}`}
                                                </div>
                                                {refCode && (
                                                    <div className="font-mono text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate max-w-[200px]">
                                                        {refCode}
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5">
                                                <div className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate max-w-[240px]">
                                                    {payment.customer_email || 'Guest Customer'}
                                                </div>
                                                {(payment.customer_name || payment.customer_phone) && (
                                                    <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate max-w-[240px]">
                                                        {[payment.customer_name, payment.customer_phone]
                                                            .filter(Boolean)
                                                            .join(' · ')}
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border',
                                                        methodKind === 'mpesa'
                                                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30'
                                                            : methodKind === 'card'
                                                              ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/30'
                                                              : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200/80 dark:border-stone-700',
                                                    )}
                                                >
                                                    {methodKind === 'mpesa' ? (
                                                        <Smartphone className="w-3 h-3" />
                                                    ) : methodKind === 'card' ? (
                                                        <CreditCard className="w-3 h-3" />
                                                    ) : (
                                                        <Wallet className="w-3 h-3" />
                                                    )}
                                                    <span>{formatMethodLabel(payment.payment_method)}</span>
                                                </span>
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5 text-right text-xs font-semibold text-stone-900 dark:text-stone-100 tabular-nums whitespace-nowrap">
                                                {formatKes(Number(payment.amount_kes || 0))}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border capitalize',
                                                        getAdminStatusBadgeClass(payment.status || 'pending'),
                                                    )}
                                                >
                                                    {payment.status || 'Pending'}
                                                </span>
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5 text-right text-xs text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap">
                                                {safeFormatDateTime(payment.created_at)}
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
