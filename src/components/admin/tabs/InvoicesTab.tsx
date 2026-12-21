import { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { adminService, InvoiceRecord } from '@/services/adminService';
import {
    AlertCircle,
    CheckCircle2,
    Clock,
    Download,
    ExternalLink,
    FileText,
    Receipt,
    RefreshCw,
    TrendingUp,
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
import { safeFormatDate } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

type InvoiceFilter = 'all' | 'paid' | 'unpaid' | 'overdue' | 'cancelled';

interface ExtendedInvoiceRecord extends InvoiceRecord {
    customer_name?: string;
    due_date?: string;
    pdf_url?: string;
    file_url?: string;
}

interface InvoiceStatsResponse {
    total_invoices?: number;
    total_amount_kes?: number;
    paid_amount_kes?: number;
    unpaid_amount_kes?: number;
    by_status?: Record<string, number>;
    amount_by_status?: Record<string, number>;
}

function normalizeInvoiceStatus(status?: string): 'paid' | 'unpaid' | 'overdue' | 'cancelled' {
    const s = String(status || 'unpaid').toLowerCase().trim();
    if (s === 'paid' || s === 'settled' || s === 'completed') return 'paid';
    if (s === 'overdue') return 'overdue';
    if (s === 'cancelled' || s === 'canceled' || s === 'void') return 'cancelled';
    return 'unpaid';
}

function formatKes(amount: number): string {
    return `KES ${Math.round(Number(amount || 0)).toLocaleString()}`;
}

export function InvoicesTab() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [invoices, setInvoices] = useState<ExtendedInvoiceRecord[]>([]);
    const [apiStats, setApiStats] = useState<InvoiceStatsResponse | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState<InvoiceFilter>('all');

    const loadData = useCallback(async (showToast = false) => {
        setLoading(true);
        setError(null);
        try {
            const [invoicesRes, statsRes] = await Promise.allSettled([
                adminService.getInvoiceRegistry(),
                adminService.getInvoiceStats(),
            ]);

            if (invoicesRes.status === 'fulfilled') {
                setInvoices(
                    Array.isArray(invoicesRes.value)
                        ? (invoicesRes.value as ExtendedInvoiceRecord[])
                        : [],
                );
            } else {
                console.error('Failed to load invoice registry:', invoicesRes.reason);
                setError('Unable to sync invoice records from the server.');
            }

            if (statsRes.status === 'fulfilled' && statsRes.value && typeof statsRes.value === 'object') {
                setApiStats(statsRes.value as InvoiceStatsResponse);
            } else {
                // Gracefully derive stats from loaded invoices when stats endpoint fails
                setApiStats(null);
            }

            if (showToast && invoicesRes.status === 'fulfilled') {
                toast.success('Invoice registry synced');
            }
        } catch (err) {
            console.error('Unexpected error loading invoices:', err);
            setError('Unable to sync invoice records from the server.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadData(false);
    }, [loadData]);

    const derived = useMemo(() => {
        let totalAmount = 0;
        let paidAmount = 0;
        let unpaidAmount = 0;
        let paidCount = 0;
        let unpaidCount = 0;
        let overdueCount = 0;
        let cancelledCount = 0;

        for (const inv of invoices) {
            const amt = Number(inv.total_kes || 0) || 0;
            const norm = normalizeInvoiceStatus(inv.status);

            totalAmount += amt;
            if (norm === 'paid') {
                paidAmount += amt;
                paidCount += 1;
            } else if (norm === 'overdue') {
                unpaidAmount += amt;
                overdueCount += 1;
            } else if (norm === 'cancelled') {
                cancelledCount += 1;
            } else {
                unpaidAmount += amt;
                unpaidCount += 1;
            }
        }

        return {
            totalInvoices: invoices.length,
            totalAmount,
            paidAmount,
            unpaidAmount,
            paidCount,
            unpaidCount,
            overdueCount,
            cancelledCount,
        };
    }, [invoices]);

    const summary = useMemo(() => {
        const hasApiStats = Boolean(apiStats && typeof apiStats.total_invoices === 'number');
        const totalAmount =
            hasApiStats && typeof apiStats?.total_amount_kes === 'number'
                ? apiStats.total_amount_kes
                : derived.totalAmount;
        const paidAmount =
            hasApiStats && typeof apiStats?.paid_amount_kes === 'number'
                ? apiStats.paid_amount_kes
                : derived.paidAmount;
        const unpaidAmount =
            hasApiStats && typeof apiStats?.unpaid_amount_kes === 'number'
                ? apiStats.unpaid_amount_kes
                : derived.unpaidAmount;
        const totalInvoices =
            hasApiStats && typeof apiStats?.total_invoices === 'number'
                ? apiStats.total_invoices
                : derived.totalInvoices;

        const collectionRate =
            totalAmount > 0 ? Math.round((paidAmount / totalAmount) * 100) : 0;

        return {
            totalAmount,
            paidAmount,
            unpaidAmount,
            totalInvoices,
            collectionRate,
        };
    }, [apiStats, derived]);

    const filteredInvoices = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return invoices.filter((inv) => {
            const norm = normalizeInvoiceStatus(inv.status);
            if (activeFilter !== 'all' && norm !== activeFilter) return false;

            if (!q) return true;
            const haystack = [
                inv.invoice_number,
                inv.order_number,
                inv.customer_email,
                inv.customer_name,
                inv.status,
                inv.id,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [invoices, searchQuery, activeFilter]);

    const filterOptions = useMemo(
        () => [
            { id: 'all', label: 'All', count: invoices.length },
            { id: 'paid', label: 'Paid', count: derived.paidCount },
            { id: 'unpaid', label: 'Unpaid', count: derived.unpaidCount },
            { id: 'overdue', label: 'Overdue', count: derived.overdueCount },
            { id: 'cancelled', label: 'Cancelled', count: derived.cancelledCount },
        ],
        [invoices.length, derived],
    );

    const handleExportCsv = () => {
        if (filteredInvoices.length === 0) {
            toast.info('No invoices to export');
            return;
        }
        const dateTag = new Date().toISOString().slice(0, 10);
        downloadCsvFile(
            `beeyield-invoices-${dateTag}.csv`,
            ['Invoice Number', 'Order Reference', 'Customer Email', 'Amount (KES)', 'Status', 'Issued Date'],
            filteredInvoices.map((inv) => [
                inv.invoice_number,
                inv.order_number || '',
                inv.customer_email || '',
                Number(inv.total_kes || 0),
                inv.status || 'unpaid',
                inv.created_at || '',
            ]),
        );
        toast.success(`Exported ${filteredInvoices.length} invoice records`);
    };

    const handleDownloadSingleInvoice = (inv: ExtendedInvoiceRecord) => {
        const directUrl = inv.pdf_url || inv.file_url;
        if (directUrl && /^https?:\/\//i.test(directUrl)) {
            window.open(directUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        const safeNum = String(inv.invoice_number || inv.id)
            .replace(/[^a-zA-Z0-9_-]/g, '-')
            .toLowerCase();
        downloadCsvFile(
            `invoice-${safeNum}.csv`,
            ['Invoice Number', 'Order Reference', 'Customer Email', 'Amount (KES)', 'Status', 'Issued Date'],
            [
                [
                    inv.invoice_number,
                    inv.order_number || '',
                    inv.customer_email || '',
                    Number(inv.total_kes || 0),
                    inv.status || 'unpaid',
                    inv.created_at || '',
                ],
            ],
        );
        toast.success(`Downloaded record for ${inv.invoice_number}`);
    };

    const hasActiveFilters = Boolean(searchQuery.trim()) || activeFilter !== 'all';

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            <AdminSectionHeader
                icon={Receipt}
                title="Invoices"
                subtitle="Customer billing registry, settlement balances, and invoice exports."
                badge={invoices.length}
                onRefresh={() => void loadData(true)}
                refreshing={loading}
                actions={
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredInvoices.length === 0}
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
                                Failed to sync invoices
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
                    label="Total Billed"
                    value={formatKes(summary.totalAmount)}
                    hint={`${summary.collectionRate}% collected across registry`}
                    icon={TrendingUp}
                    tone="neutral"
                    onClick={() => setActiveFilter('all')}
                />
                <AdminKpiCard
                    label="Paid"
                    value={formatKes(summary.paidAmount)}
                    hint={`${derived.paidCount} settled invoices`}
                    icon={CheckCircle2}
                    tone="emerald"
                    onClick={() => setActiveFilter('paid')}
                />
                <AdminKpiCard
                    label="Outstanding"
                    value={formatKes(summary.unpaidAmount)}
                    hint={`${derived.unpaidCount} unpaid${derived.overdueCount > 0 ? ` · ${derived.overdueCount} overdue` : ''}`}
                    icon={Clock}
                    tone={derived.overdueCount > 0 ? 'rose' : 'amber'}
                    onClick={() => setActiveFilter(derived.overdueCount > 0 ? 'overdue' : 'unpaid')}
                />
                <AdminKpiCard
                    label="Total Invoices"
                    value={summary.totalInvoices.toLocaleString()}
                    hint={
                        derived.cancelledCount > 0
                            ? `${derived.cancelledCount} cancelled`
                            : 'Active billing ledger'
                    }
                    icon={FileText}
                    tone="sky"
                    onClick={() => setActiveFilter('all')}
                />
            </div>

            <AdminSearchToolbar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder="Search by invoice #, order #, or email..."
                filters={filterOptions}
                activeFilter={activeFilter}
                onFilterChange={(id) => setActiveFilter(id as InvoiceFilter)}
                rightSlot={
                    <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums px-1">
                        Showing {filteredInvoices.length} of {invoices.length}
                    </span>
                }
            />

            <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-stone-50/90 dark:bg-stone-900/60 border-b border-stone-200/80 dark:border-stone-800 hover:bg-stone-50/90 dark:hover:bg-stone-900/60">
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Invoice #
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Order Ref
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Customer
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Amount (KES)
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Status
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Issued
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Record
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && invoices.length === 0 ? (
                                Array.from({ length: 5 }).map((_, idx) => (
                                    <TableRow
                                        key={`invoice-skeleton-${idx}`}
                                        className="border-b border-stone-100 dark:border-stone-800/70"
                                    >
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-4 w-28 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-4 w-24 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-4 w-44 rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-4 w-20 ml-auto rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-6 w-16 rounded-full bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-4 w-24 ml-auto rounded-md bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-8 w-8 ml-auto rounded-lg bg-stone-200/70 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : filteredInvoices.length === 0 ? (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell colSpan={7} className="p-0">
                                        <AdminEmptyState
                                            icon={Receipt}
                                            title={
                                                hasActiveFilters
                                                    ? 'No matching invoices'
                                                    : 'No invoices generated yet'
                                            }
                                            description={
                                                hasActiveFilters
                                                    ? 'Try clearing your search query or switching the status filter.'
                                                    : 'Customer invoices generated from shop and B2B orders will appear here.'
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
                                filteredInvoices.map((inv) => {
                                    const normStatus = normalizeInvoiceStatus(inv.status);
                                    const statusBadgeClass =
                                        normStatus === 'overdue'
                                            ? getAdminStatusBadgeClass('failed')
                                            : normStatus === 'unpaid'
                                              ? getAdminStatusBadgeClass('pending')
                                              : getAdminStatusBadgeClass(normStatus);
                                    const hasPdf = Boolean(
                                        (inv.pdf_url || inv.file_url) &&
                                            /^https?:\/\//i.test(inv.pdf_url || inv.file_url || ''),
                                    );

                                    return (
                                        <TableRow
                                            key={inv.id}
                                            className="border-b border-stone-100 dark:border-stone-800/70 last:border-0 hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors"
                                        >
                                            <TableCell className="px-4 py-3.5 font-mono text-xs font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                                                {inv.invoice_number}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5 font-mono text-xs text-stone-500 dark:text-stone-400 whitespace-nowrap">
                                                {inv.order_number || '—'}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5">
                                                <div className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate max-w-[240px]">
                                                    {inv.customer_email || 'Guest Customer'}
                                                </div>
                                                {inv.customer_name && (
                                                    <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate max-w-[240px]">
                                                        {inv.customer_name}
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5 text-right text-xs font-semibold text-stone-900 dark:text-stone-100 tabular-nums whitespace-nowrap">
                                                {formatKes(Number(inv.total_kes || 0))}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border capitalize',
                                                        statusBadgeClass,
                                                    )}
                                                >
                                                    {inv.status || 'Unpaid'}
                                                </span>
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5 text-right text-xs text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap">
                                                {safeFormatDate(inv.created_at)}
                                            </TableCell>
                                            <TableCell className="px-4 py-3.5 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDownloadSingleInvoice(inv)}
                                                    title={
                                                        hasPdf
                                                            ? 'Open Invoice PDF'
                                                            : 'Download Invoice CSV'
                                                    }
                                                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 hover:border-emerald-300 dark:hover:border-emerald-500/40 text-stone-600 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                                                >
                                                    {hasPdf ? (
                                                        <ExternalLink className="w-3.5 h-3.5" />
                                                    ) : (
                                                        <Download className="w-3.5 h-3.5" />
                                                    )}
                                                </button>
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
