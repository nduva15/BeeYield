import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminService, DocumentLog } from '@/services/adminService';
import { Loader2, FileText, Download, FileSpreadsheet, RefreshCw, Files, Search } from "lucide-react";
import { glass, PageHeader, GlassStatCard } from '@/components/beeyield/GlassTheme';
import { safeFormatDateTime } from '@/lib/adminFarmerLinkage';
import { cn } from '@/lib/utils';

export function DocumentsRegistryTab() {
    const [loading, setLoading] = useState(true);
    const [documents, setDocuments] = useState<DocumentLog[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        setLoading(true);
        try {
            const [docsData, statsData] = await Promise.all([
                adminService.getGeneratedDocuments(),
                adminService.getDocumentStats(),
            ]);
            setDocuments(docsData || []);
            setStats(statsData);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const filteredDocuments = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return documents;
        return documents.filter((d) =>
            [d.document_name, d.document_type, d.category, d.file_format]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q),
        );
    }, [documents, searchQuery]);

    const getFileIcon = (fmt: string) => {
        if (fmt === 'pdf') return <FileText className="h-4 w-4 text-[#f59e0b]" />;
        if (fmt?.includes('xls')) return <FileSpreadsheet className="h-4 w-4 text-emerald-500" />;
        return <FileText className="h-4 w-4 text-muted-foreground" />;
    };

    return (
        <div className="space-y-5 animate-in fade-in duration-300">
            <PageHeader
                icon={Files}
                label="Documents"
                title="Document Registry"
                subtitle="Archive of generated certificates, harvest reports, invoices, and data exports."
                actions={
                    <Button variant="outline" size="sm" className={glass.btnSecondary} onClick={loadData}>
                        <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                        <span>Refresh</span>
                    </Button>
                }
            />

            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4">
                <GlassStatCard label="Total Files" value={stats?.total_documents ?? documents.length} icon={Files} color="text-[#f59e0b]" />
                <GlassStatCard label="PDF Reports" value={stats?.by_format?.pdf || 0} icon={FileText} color="text-sky-500" index={1} />
                <GlassStatCard label="Spreadsheets" value={(stats?.by_format?.xlsx || 0) + (stats?.by_format?.xls || 0)} icon={FileSpreadsheet} color="text-emerald-500" index={2} />
                <GlassStatCard label="Downloads" value={stats?.total_downloads || 0} icon={Download} color="text-amber-500" index={3} />
            </div>

            <div className={cn(glass.filterBar)}>
                <div className="relative w-full sm:max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search document name, type, category..."
                        className="h-9 pl-9 text-xs rounded-xl bg-background border-border"
                    />
                </div>
            </div>

            <div className={cn(glass.table)}>
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-amber-500/[0.07] dark:bg-amber-500/10 border-b border-border/80 hover:bg-amber-500/[0.07]">
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Document</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Type</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Category</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Generated</TableHead>
                                <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground text-right">Action</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading && filteredDocuments.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="py-16 text-center">
                                        <Loader2 className="h-7 w-7 animate-spin text-[#f59e0b] mx-auto" />
                                        <p className="mt-3 text-xs text-muted-foreground">Loading documents...</p>
                                    </TableCell>
                                </TableRow>
                            ) : filteredDocuments.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} className="py-16 text-center">
                                        <Files className="h-7 w-7 text-muted-foreground/30 mx-auto mb-2" />
                                        <p className="text-sm font-semibold text-foreground">No documents archived yet</p>
                                        <p className="text-xs text-muted-foreground mt-1">Exported PDFs, spreadsheets, and certificates will appear here.</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredDocuments.map((doc) => (
                                    <TableRow key={doc.id} className="even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors border-b border-border/50 last:border-0">
                                        <TableCell className="px-4 py-3">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-8 h-8 rounded-lg bg-muted/60 border border-border flex items-center justify-center shrink-0">
                                                    {getFileIcon(doc.file_format)}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-xs font-semibold text-foreground truncate max-w-[240px]">{doc.document_name}</div>
                                                    <div className="text-[10px] font-mono uppercase text-muted-foreground">{doc.file_format || 'file'}</div>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-xs text-muted-foreground capitalize">
                                            {(doc.document_type || '').replace(/_/g, ' ')}
                                        </TableCell>
                                        <TableCell className="px-4 py-3">
                                            <Badge variant="outline" className="text-[10px] font-semibold px-2 py-0.5 rounded-md border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 capitalize">
                                                {doc.category || 'General'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                            {safeFormatDateTime(doc.created_at)}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right">
                                            <Button variant="outline" size="sm" className="h-8 rounded-lg border-border text-xs font-semibold hover:bg-amber-500/10 hover:text-[#f59e0b]">
                                                <Download className="h-3.5 w-3.5 mr-1.5" />
                                                Download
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
