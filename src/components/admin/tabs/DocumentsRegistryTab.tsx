import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { adminService, DocumentLog } from '@/services/adminService';
import {
    FileText,
    Download,
    FileSpreadsheet,
    RefreshCw,
    Files,
    AlertCircle,
    ExternalLink,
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
import { safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

type FormatFilter = 'all' | 'pdf' | 'spreadsheet' | 'other';

function isSpreadsheetFormat(fmt?: string): boolean {
    const f = String(fmt || '').toLowerCase();
    return f.includes('xls') || f === 'csv';
}

function getFileIcon(fmt?: string) {
    const f = String(fmt || '').toLowerCase();
    if (f === 'pdf') return <FileText className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    if (isSpreadsheetFormat(f)) return <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
    return <FileText className="h-4 w-4 text-stone-500 dark:text-stone-400" />;
}

export function DocumentsRegistryTab() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [documents, setDocuments] = useState<DocumentLog[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');

    const loadData = useCallback(async () => {
        setLoading(true);
        setError(null);

        const [docsResult, statsResult] = await Promise.allSettled([
            adminService.getGeneratedDocuments(),
            adminService.getDocumentStats(),
        ]);

        if (docsResult.status === 'fulfilled') {
            setDocuments(Array.isArray(docsResult.value) ? docsResult.value : []);
        } else {
            console.error('Failed to load document registry:', docsResult.reason);
            setError('Could not load generated documents from the server. Try syncing again.');
        }

        if (statsResult.status === 'fulfilled' && statsResult.value && typeof statsResult.value === 'object') {
            setStats(statsResult.value);
        } else {
            setStats(null);
        }

        setLoading(false);
    }, []);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const computedStats = useMemo(() => {
        let derivedPdf = 0;
        let derivedSpreadsheets = 0;
        let derivedOther = 0;
        let derivedDownloads = 0;

        for (const d of documents) {
            const fmt = String(d.file_format || '').toLowerCase();
            if (fmt === 'pdf') derivedPdf++;
            else if (isSpreadsheetFormat(fmt)) derivedSpreadsheets++;
            else derivedOther++;
            derivedDownloads += Number(d.download_count) || 0;
        }

        const hasApiByFormat =
            stats?.by_format && typeof stats.by_format === 'object' && Object.keys(stats.by_format).length > 0;

        const totalDocs =
            typeof stats?.total_documents === 'number' && !Number.isNaN(stats.total_documents)
                ? stats.total_documents
                : documents.length;
        const pdfCount = hasApiByFormat ? Number(stats.by_format.pdf) || 0 : derivedPdf;
        const spreadsheetCount = hasApiByFormat
            ? (Number(stats.by_format.xlsx) || 0) +
              (Number(stats.by_format.xls) || 0) +
              (Number(stats.by_format.csv) || 0)
            : derivedSpreadsheets;
        const totalDownloads =
            typeof stats?.total_downloads === 'number' && !Number.isNaN(stats.total_downloads)
                ? stats.total_downloads
                : derivedDownloads;

        return {
            totalDocs,
            pdfCount,
            spreadsheetCount,
            otherCount: derivedOther,
            totalDownloads,
            derivedPdf,
            derivedSpreadsheets,
        };
    }, [documents, stats]);

    const availableCategories = useMemo(() => {
        const set = new Set<string>();
        for (const d of documents) {
            if (d.category) set.add(d.category);
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [documents]);

    const filteredDocuments = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return documents.filter((d) => {
            const fmt = String(d.file_format || '').toLowerCase();
            if (formatFilter === 'pdf' && fmt !== 'pdf') return false;
            if (formatFilter === 'spreadsheet' && !isSpreadsheetFormat(fmt)) return false;
            if (formatFilter === 'other' && (fmt === 'pdf' || isSpreadsheetFormat(fmt))) return false;
            if (categoryFilter !== 'all' && (d.category || '') !== categoryFilter) return false;
            if (!q) return true;
            return [
                d.document_name,
                d.document_type,
                d.category,
                d.file_format,
                d.related_entity_reference,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q);
        });
    }, [documents, formatFilter, categoryFilter, searchQuery]);

    const filterOptions = useMemo(
        () => [
            { id: 'all', label: 'All Files', count: documents.length },
            { id: 'pdf', label: 'PDF', count: computedStats.derivedPdf },
            { id: 'spreadsheet', label: 'Spreadsheets', count: computedStats.derivedSpreadsheets },
            ...(computedStats.otherCount > 0
                ? [{ id: 'other', label: 'Other', count: computedStats.otherCount }]
                : []),
        ],
        [documents.length, computedStats],
    );

    const handleExportCsv = useCallback(() => {
        downloadCsvFile(
            `beeyield-document-registry-${new Date().toISOString().slice(0, 10)}.csv`,
            ['Document Name', 'Format', 'Type', 'Category', 'Reference', 'Downloads', 'Generated'],
            filteredDocuments.map((doc) => [
                doc.document_name || '',
                (doc.file_format || 'file').toUpperCase(),
                (doc.document_type || '').replace(/_/g, ' '),
                doc.category || 'General',
                doc.related_entity_reference || '',
                Number(doc.download_count) || 0,
                safeFormatDateTime(doc.created_at),
            ]),
        );
    }, [filteredDocuments]);

    const handleDownloadDocument = useCallback((doc: DocumentLog) => {
        const externalUrl = (doc as any).file_url || (doc as any).download_url || (doc as any).url;
        if (externalUrl && typeof externalUrl === 'string') {
            window.open(externalUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        const safeSlug = String(doc.document_name || doc.id || 'document')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
        downloadCsvFile(
            `${safeSlug || 'document'}-record.csv`,
            ['ID', 'Document Name', 'Format', 'Type', 'Category', 'Reference', 'Downloads', 'Generated'],
            [
                [
                    doc.id,
                    doc.document_name || '',
                    (doc.file_format || 'file').toUpperCase(),
                    (doc.document_type || '').replace(/_/g, ' '),
                    doc.category || 'General',
                    doc.related_entity_reference || '',
                    Number(doc.download_count) || 0,
                    safeFormatDateTime(doc.created_at),
                ],
            ],
        );
    }, []);

    const hasActiveFilters = Boolean(searchQuery.trim()) || formatFilter !== 'all' || categoryFilter !== 'all';

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <AdminSectionHeader
                icon={Files}
                title="Document Registry"
                subtitle="Archive of generated certificates, harvest reports, invoices, and operational exports."
                badge={filteredDocuments.length}
                onRefresh={loadData}
                refreshing={loading}
                actions={
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredDocuments.length === 0}
                        className={ADMIN_SECONDARY_BTN_CLASS}
                    >
                        <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Export CSV</span>
                    </button>
                }
            />

            {error && (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p className="text-xs sm:text-sm font-medium">{error}</p>
                    </div>
                    <button
                        type="button"
                        onClick={loadData}
                        disabled={loading}
                        className={cn(ADMIN_SECONDARY_BTN_CLASS, 'h-8 px-3 text-xs shrink-0')}
                    >
                        <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
                        <span>Sync</span>
                    </button>
                </div>
            )}

            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <AdminKpiCard
                    label="Total Files"
                    value={computedStats.totalDocs}
                    hint="Archived system artifacts"
                    icon={Files}
                    tone="emerald"
                    onClick={() => setFormatFilter('all')}
                />
                <AdminKpiCard
                    label="PDF Reports"
                    value={computedStats.pdfCount}
                    hint="Certificates & invoices"
                    icon={FileText}
                    tone="amber"
                    onClick={() => setFormatFilter('pdf')}
                />
                <AdminKpiCard
                    label="Spreadsheets"
                    value={computedStats.spreadsheetCount}
                    hint="XLSX, XLS & CSV exports"
                    icon={FileSpreadsheet}
                    tone="sky"
                    onClick={() => setFormatFilter('spreadsheet')}
                />
                <AdminKpiCard
                    label="Total Downloads"
                    value={computedStats.totalDownloads}
                    hint="Recorded retrievals"
                    icon={Download}
                    tone="neutral"
                />
            </div>

            <AdminSearchToolbar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder="Search document name, type, category, reference..."
                filters={filterOptions}
                activeFilter={formatFilter}
                onFilterChange={(id) => setFormatFilter(id as FormatFilter)}
                rightSlot={
                    availableCategories.length > 0 ? (
                        <select
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            aria-label="Filter by category"
                            className="h-9 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all cursor-pointer capitalize"
                        >
                            <option value="all">All categories</option>
                            {availableCategories.map((cat) => (
                                <option key={cat} value={cat}>
                                    {cat}
                                </option>
                            ))}
                        </select>
                    ) : undefined
                }
            />

            <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-stone-50/80 dark:bg-stone-900/60 border-b border-stone-200/80 dark:border-stone-800 hover:bg-stone-50/80 dark:hover:bg-stone-900/60">
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Document
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Type
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Category
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Downloads
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    Generated
                                </TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 text-right">
                                    Action
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && documents.length === 0 ? (
                                Array.from({ length: 5 }).map((_, idx) => (
                                    <TableRow
                                        key={`skeleton-${idx}`}
                                        className="border-b border-stone-100 dark:border-stone-800/70 last:border-0"
                                    >
                                        <TableCell className="px-4 py-3.5">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-8 h-8 rounded-xl bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                <div className="space-y-1.5">
                                                    <div className="h-3.5 w-36 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                    <div className="h-3 w-16 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-3.5 w-24 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-5 w-20 rounded-full bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-3.5 w-8 ml-auto rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5">
                                            <div className="h-3.5 w-28 rounded-md bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                        <TableCell className="px-4 py-3.5 text-right">
                                            <div className="h-8 w-24 ml-auto rounded-xl bg-stone-100 dark:bg-stone-800 animate-pulse" />
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : filteredDocuments.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="p-0">
                                        <AdminEmptyState
                                            icon={Files}
                                            title={hasActiveFilters ? 'No matching documents' : 'No documents archived yet'}
                                            description={
                                                hasActiveFilters
                                                    ? 'Clear your search or format filter to browse the full document archive.'
                                                    : 'Exported PDFs, spreadsheets, invoices, and certificates will appear here once generated.'
                                            }
                                            action={
                                                hasActiveFilters ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSearchQuery('');
                                                            setFormatFilter('all');
                                                            setCategoryFilter('all');
                                                        }}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        Reset filters
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={loadData}
                                                        className={ADMIN_SECONDARY_BTN_CLASS}
                                                    >
                                                        <RefreshCw className="w-3.5 h-3.5" />
                                                        <span>Sync registry</span>
                                                    </button>
                                                )
                                            }
                                        />
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredDocuments.map((doc) => {
                                    const hasExternalUrl = Boolean(
                                        (doc as any).file_url || (doc as any).download_url || (doc as any).url,
                                    );
                                    return (
                                        <TableRow
                                            key={doc.id}
                                            className="border-b border-stone-100 dark:border-stone-800/70 last:border-0 hover:bg-stone-50/80 dark:hover:bg-stone-900/50 transition-colors"
                                        >
                                            <TableCell className="px-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-xl bg-stone-100/90 dark:bg-stone-800/90 border border-stone-200/70 dark:border-stone-700/70 flex items-center justify-center shrink-0">
                                                        {getFileIcon(doc.file_format)}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate max-w-[260px]">
                                                            {doc.document_name || 'Untitled document'}
                                                        </div>
                                                        <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                                                            <span className="font-mono uppercase font-semibold">
                                                                {doc.file_format || 'file'}
                                                            </span>
                                                            {doc.related_entity_reference && (
                                                                <>
                                                                    <span>·</span>
                                                                    <span className="font-mono truncate max-w-[140px]">
                                                                        {doc.related_entity_reference}
                                                                    </span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-xs text-stone-600 dark:text-stone-300 capitalize">
                                                {(doc.document_type || 'report').replace(/_/g, ' ')}
                                            </TableCell>
                                            <TableCell className="px-4 py-3">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize',
                                                        getAdminStatusBadgeClass(
                                                            doc.category?.toLowerCase() === 'billing' ||
                                                                doc.category?.toLowerCase() === 'finance'
                                                                ? 'paid'
                                                                : 'pending',
                                                        ),
                                                    )}
                                                >
                                                    {doc.category || 'General'}
                                                </span>
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right font-mono text-xs font-semibold text-stone-700 dark:text-stone-300 tabular-nums">
                                                {Number(doc.download_count) || 0}
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums whitespace-nowrap">
                                                {safeFormatDateTime(doc.created_at)}
                                            </TableCell>
                                            <TableCell className="px-4 py-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDownloadDocument(doc)}
                                                    className={cn(ADMIN_SECONDARY_BTN_CLASS, 'h-8 px-3 text-xs')}
                                                    title={
                                                        hasExternalUrl
                                                            ? 'Open archived document file'
                                                            : 'Export document metadata record as CSV'
                                                    }
                                                >
                                                    {hasExternalUrl ? (
                                                        <ExternalLink className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                                    ) : (
                                                        <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                                    )}
                                                    <span>{hasExternalUrl ? 'Open' : 'Export'}</span>
                                                </button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </div>

                {filteredDocuments.length > 0 && (
                    <div className="px-4 py-2.5 bg-stone-50/70 dark:bg-stone-900/50 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span>
                            Showing{' '}
                            <strong className="text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                                {filteredDocuments.length}
                            </strong>{' '}
                            of{' '}
                            <strong className="text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                                {documents.length}
                            </strong>{' '}
                            archived files
                        </span>
                        <span className="font-mono tabular-nums">
                            {filteredDocuments.reduce((s, d) => s + (Number(d.download_count) || 0), 0)} downloads in view
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}
