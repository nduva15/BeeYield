import React, { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LinkedFarmerBundle, safeFormatDate } from '@/lib/adminFarmerLinkage';
import {
    CheckCircle2,
    Database,
    Droplets,
    Edit,
    ExternalLink,
    Globe,
    MapPin,
    Phone,
    Search,
    Trash2,
    User,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FarmerSplitModalTarget {
    farmerName: string;
    farmerEmail?: string;
    farmer: LinkedFarmerBundle | null;
    harvests: any[];
    batches: any[];
}

interface FarmerHarvestsBatchesDialogProps {
    target: FarmerSplitModalTarget | null;
    open: boolean;
    onClose: () => void;
    onOpenFullProfile: (target: FarmerSplitModalTarget) => void;
    onViewBatch: (batch: any) => void;
    onEditBatch: (batch: any) => void;
    onDeleteBatch: (id: string) => void;
    onEditHarvest: (harvest: any) => void;
    onDeleteHarvest: (id: string) => void;
}

export const FarmerHarvestsBatchesDialog: React.FC<FarmerHarvestsBatchesDialogProps> = ({
    target,
    open,
    onClose,
    onOpenFullProfile,
    onViewBatch,
    onEditBatch,
    onDeleteBatch,
    onEditHarvest,
    onDeleteHarvest,
}) => {
    const [search, setSearch] = useState('');

    const { filteredHarvests, filteredBatches, totalHarvestKg, totalBatchKg } = useMemo(() => {
        if (!target) {
            return { filteredHarvests: [], filteredBatches: [], totalHarvestKg: 0, totalBatchKg: 0 };
        }
        const q = search.trim().toLowerCase();
        const harvests = q
            ? target.harvests.filter((h) =>
                [h.honey_type, h.hive_code, h.hive?.hive_code, h.batch_code, h.apiary_name, h.harvest_date, h.date]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase()
                    .includes(q),
            )
            : target.harvests;

        const batches = q
            ? target.batches.filter((b) =>
                [b.batch_code, b.honey_type, b.hive_code, b.apiary_name, b.status, b.harvest_date, b.h_date]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase()
                    .includes(q),
            )
            : target.batches;

        const hKg = target.harvests.reduce((s, h) => s + (Number(h?.quantity_kg ?? h?.weight_kg ?? 0) || 0), 0);
        const bKg = target.batches.reduce((s, b) => s + (Number(b?.quantity_kg ?? 0) || 0), 0);
        return { filteredHarvests: harvests, filteredBatches: batches, totalHarvestKg: hKg, totalBatchKg: bKg };
    }, [target, search]);

    if (!target) return null;

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) { setSearch(''); onClose(); } }}>
            <DialogContent className="max-w-5xl w-[95vw] p-0 rounded-2xl border border-border bg-card shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
                {/* Header */}
                <DialogHeader className="px-6 py-4 bg-[#1B9157]/[0.06] border-b border-border shrink-0 space-y-0">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-6">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[#1B9157]/15 border border-[#1B9157]/30 text-[#1B9157] dark:text-emerald-300 flex items-center justify-center shrink-0">
                                <User className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <DialogTitle className="text-base font-extrabold text-foreground truncate">
                                        {target.farmerName}
                                    </DialogTitle>
                                    {target.farmer?.occupationLabel && (
                                        <Badge
                                            variant="outline"
                                            className="text-xs font-semibold px-2 py-0 border-[#1B9157]/30 bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300"
                                        >
                                            {target.farmer.occupationLabel}
                                        </Badge>
                                    )}
                                </div>
                                <DialogDescription className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                                    {(target.farmer?.email || target.farmerEmail) && (
                                        <span>{target.farmer?.email || target.farmerEmail}</span>
                                    )}
                                    {target.farmer?.phone && (
                                        <span className="inline-flex items-center gap-1 font-mono">
                                            <Phone className="w-3 h-3" /> {target.farmer.phone}
                                        </span>
                                    )}
                                    {target.farmer?.locationDisplay && target.farmer.locationDisplay !== '—' && (
                                        <span className="inline-flex items-center gap-1">
                                            <MapPin className="w-3 h-3" /> {target.farmer.locationDisplay}
                                        </span>
                                    )}
                                </DialogDescription>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <div className="relative w-44 sm:w-52">
                                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Filter records..."
                                    className="h-8 pl-8 text-xs rounded-lg bg-background border-border"
                                />
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => onOpenFullProfile(target)}
                                className="h-8 px-3 text-xs font-semibold bg-[#1B9157] hover:bg-[#157a48] text-white rounded-lg gap-1.5"
                            >
                                <span>Full Profile</span>
                                <ExternalLink className="w-3 h-3" />
                            </Button>
                        </div>
                    </div>
                </DialogHeader>

                {/* Split Body: Harvests LEFT | Batches RIGHT */}
                <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border flex-1 min-h-0 overflow-hidden">
                    {/* LEFT: Individual Farmer Harvests */}
                    <div className="flex flex-col min-h-0">
                        <div className="px-5 py-3 bg-muted/30 border-b border-border flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2">
                                <span className="p-1.5 rounded-lg bg-[#1B9157]/12 text-[#1B9157] dark:text-emerald-400">
                                    <Droplets className="w-3.5 h-3.5" />
                                </span>
                                <div>
                                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                                        Harvests ({filteredHarvests.length})
                                    </h3>
                                    <p className="text-xs text-muted-foreground">Recorded extractions for this farmer</p>
                                </div>
                            </div>
                            <span className="text-xs font-mono font-extrabold text-[#1B9157] dark:text-emerald-400 tabular-nums">
                                {totalHarvestKg.toFixed(1)} kg
                            </span>
                        </div>

                        <div className="p-4 space-y-2 overflow-y-auto flex-1">
                            {filteredHarvests.length === 0 ? (
                                <div className="py-12 text-center text-xs text-muted-foreground rounded-xl border border-dashed border-border bg-muted/20">
                                    No harvest records found for {target.farmerName}.
                                </div>
                            ) : (
                                filteredHarvests.map((h, idx) => (
                                    <div
                                        key={h.id || `h-${idx}`}
                                        className="p-3 rounded-xl border border-border/70 bg-muted/25 hover:bg-[#1B9157]/[0.04] transition-colors flex items-center justify-between gap-3"
                                    >
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="font-mono text-xs font-bold text-foreground">
                                                    {safeFormatDate(h.harvest_date || h.date)}
                                                </span>
                                                <span className="text-muted-foreground">·</span>
                                                <span className="text-xs font-semibold text-foreground truncate">
                                                    {h.honey_type || 'Raw Honey'}
                                                </span>
                                            </div>
                                            <div className="text-[11px] text-muted-foreground font-mono truncate mt-0.5">
                                                {h.hive?.hive_code || h.hive_code ? `Hive ${h.hive?.hive_code || h.hive_code}` : 'Apiary harvest'}
                                                {h.apiary_name ? ` · ${h.apiary_name}` : ''}
                                                {h.batch_code ? ` · ${h.batch_code}` : ''}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="font-mono text-xs font-extrabold text-[#1B9157] dark:text-emerald-400 tabular-nums">
                                                {Number(h.quantity_kg ?? h.weight_kg ?? 0).toFixed(1)} kg
                                            </span>
                                            <Button
                                                size="icon"
                                                variant="outline"
                                                className="h-7 w-7 rounded-lg border-border hover:bg-[#1B9157]/10 hover:text-[#1B9157]"
                                                onClick={() => onEditHarvest(h)}
                                                title="Edit Harvest"
                                            >
                                                <Edit className="w-3 h-3" />
                                            </Button>
                                            <Button
                                                size="icon"
                                                variant="outline"
                                                className="h-7 w-7 rounded-lg border-border text-destructive hover:bg-destructive/10"
                                                onClick={() => onDeleteHarvest(h.id)}
                                                title="Delete Harvest"
                                            >
                                                <Trash2 className="w-3 h-3" />
                                            </Button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    {/* RIGHT: Individual Farmer Batches */}
                    <div className="flex flex-col min-h-0">
                        <div className="px-5 py-3 bg-muted/30 border-b border-border flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2">
                                <span className="p-1.5 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400">
                                    <Database className="w-3.5 h-3.5" />
                                </span>
                                <div>
                                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                                        Batches ({filteredBatches.length})
                                    </h3>
                                    <p className="text-xs text-muted-foreground">Traceability &amp; verified honey batches</p>
                                </div>
                            </div>
                            <span className="text-xs font-mono font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                                {totalBatchKg.toFixed(1)} kg
                            </span>
                        </div>

                        <div className="p-4 space-y-2 overflow-y-auto flex-1">
                            {filteredBatches.length === 0 ? (
                                <div className="py-12 text-center text-xs text-muted-foreground rounded-xl border border-dashed border-border bg-muted/20">
                                    No traceability batches linked to {target.farmerName}.
                                </div>
                            ) : (
                                filteredBatches.map((b, idx) => {
                                    const isVerified = Boolean(b.block_hash) || String(b.status || '').toLowerCase() === 'verified';
                                    return (
                                        <div
                                            key={b.id || b.batch_code || `b-${idx}`}
                                            className="p-3 rounded-xl border border-border/70 bg-muted/25 hover:bg-amber-500/[0.05] transition-colors flex items-center justify-between gap-3"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => onViewBatch(b)}
                                                className="text-left min-w-0 flex-1"
                                            >
                                                <div className="flex items-center gap-1.5">
                                                    <CheckCircle2
                                                        className={cn(
                                                            'w-3.5 h-3.5 shrink-0',
                                                            isVerified ? 'text-[#1B9157]' : 'text-amber-500',
                                                        )}
                                                    />
                                                    <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline truncate">
                                                        {b.batch_code || `Batch #${idx + 1}`}
                                                    </span>
                                                </div>
                                                <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                                                    {b.honey_type || 'Raw Honey'} · {safeFormatDate(b.harvest_date || b.h_date)}
                                                    {b.hive_code && b.hive_code !== 'N/A' ? ` · Hive ${b.hive_code}` : ''}
                                                </div>
                                            </button>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <span className="font-mono text-xs font-extrabold text-foreground tabular-nums mr-1">
                                                    {Number(b.quantity_kg || 0).toFixed(1)} kg
                                                </span>
                                                {b.batch_code && (
                                                    <Button
                                                        size="icon"
                                                        variant="outline"
                                                        className="h-7 w-7 rounded-lg border-border text-[#1B9157] hover:bg-[#1B9157]/10"
                                                        onClick={() => window.open(`/trace?code=${b.batch_code}`, '_blank', 'noopener,noreferrer')}
                                                        title="Open public traceability record"
                                                    >
                                                        <Globe className="w-3 h-3" />
                                                    </Button>
                                                )}
                                                <Button
                                                    size="icon"
                                                    variant="outline"
                                                    className="h-7 w-7 rounded-lg border-border text-sky-500 hover:bg-sky-500/10"
                                                    onClick={() => onEditBatch(b)}
                                                    title="Edit Batch"
                                                >
                                                    <Edit className="w-3 h-3" />
                                                </Button>
                                                <Button
                                                    size="icon"
                                                    variant="outline"
                                                    className="h-7 w-7 rounded-lg border-border text-destructive hover:bg-destructive/10"
                                                    onClick={() => onDeleteBatch(b.id)}
                                                    title="Delete Batch"
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
};
