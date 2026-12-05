import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LinkedFarmerBundle, safeFormatDate } from '@/lib/adminFarmerLinkage';
import {
    CheckCircle2,
    Database,
    Droplets,
    ExternalLink,
    Globe,
    MapPin,
    Phone,
    User,
    X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface FarmerInlineDropdownProps {
    farmerName: string;
    farmerEmail?: string | null;
    farmer: LinkedFarmerBundle | null;
    fallbackHarvests?: any[];
    fallbackBatches?: any[];
    onOpenFullProfile: () => void;
    onViewBatch?: (batch: any) => void;
    onClose: () => void;
}

export const FarmerInlineDropdown: React.FC<FarmerInlineDropdownProps> = ({
    farmerName,
    farmerEmail,
    farmer,
    fallbackHarvests = [],
    fallbackBatches = [],
    onOpenFullProfile,
    onViewBatch,
    onClose,
}) => {
    const farmerHarvests = farmer?.harvests?.length ? farmer.harvests : fallbackHarvests;
    const farmerBatches = farmer?.batches?.length ? farmer.batches : fallbackBatches;
    const totalHarvestKg = farmer
        ? farmer.totalHarvestKg
        : farmerHarvests.reduce((sum, h) => sum + (Number(h?.quantity_kg ?? h?.weight_kg ?? 0) || 0), 0);

    return (
        <div
            onClick={(e) => e.stopPropagation()}
            className="mx-3 my-2.5 rounded-xl border border-[#1B9157]/30 bg-card shadow-sm overflow-hidden animate-in fade-in slide-in-from-top-1 duration-200"
        >
            {/* Header Bar */}
            <div className="px-4 py-3 bg-[#1B9157]/[0.06] border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#1B9157]/15 border border-[#1B9157]/30 text-[#1B9157] dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold text-foreground truncate">{farmerName}</span>
                            {farmer?.occupationLabel && (
                                <Badge
                                    variant="outline"
                                    className="text-[10px] font-semibold px-1.5 py-0 border-[#1B9157]/30 bg-[#1B9157]/10 text-[#1B9157] dark:text-emerald-300"
                                >
                                    {farmer.occupationLabel}
                                </Badge>
                            )}
                            <span className="text-[11px] font-mono font-bold text-[#1B9157] dark:text-emerald-400">
                                {totalHarvestKg.toFixed(1)} kg total
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground mt-0.5">
                            {(farmer?.email || farmerEmail) && <span>{farmer?.email || farmerEmail}</span>}
                            {farmer?.phone && (
                                <span className="inline-flex items-center gap-1 font-mono">
                                    <Phone className="w-3 h-3" /> {farmer.phone}
                                </span>
                            )}
                            {farmer?.locationDisplay && (
                                <span className="inline-flex items-center gap-1">
                                    <MapPin className="w-3 h-3" /> {farmer.locationDisplay}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        onClick={onOpenFullProfile}
                        className="h-7 px-2.5 text-[11px] font-semibold bg-[#1B9157] hover:bg-[#157a48] text-white rounded-lg gap-1.5"
                    >
                        <span>Full Farmer Details</span>
                        <ExternalLink className="w-3 h-3" />
                    </Button>
                    <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={onClose}
                        className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                        title="Close dropdown"
                    >
                        <X className="w-3.5 h-3.5" />
                    </Button>
                </div>
            </div>

            {/* Two-Column Individual Harvests & Batches Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border">
                {/* Farmer's Harvests */}
                <div className="p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B9157] dark:text-emerald-400 inline-flex items-center gap-1.5">
                            <Droplets className="w-3.5 h-3.5" />
                            Individual Harvests ({farmerHarvests.length})
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                            {totalHarvestKg.toFixed(1)} kg
                        </span>
                    </div>

                    {farmerHarvests.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-4 text-center bg-muted/25 rounded-lg border border-dashed border-border">
                            No harvests recorded for this farmer yet.
                        </p>
                    ) : (
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {farmerHarvests.map((h: any, idx: number) => (
                                <div
                                    key={h.id || `${h.harvest_date || idx}-${idx}`}
                                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-muted/35 border border-border/60 text-xs"
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <span className="font-mono text-[11px] font-semibold text-foreground">
                                                {safeFormatDate(h.harvest_date || h.date)}
                                            </span>
                                            <span className="text-muted-foreground">·</span>
                                            <span className="font-medium text-foreground truncate">
                                                {h.honey_type || 'Raw Honey'}
                                            </span>
                                        </div>
                                        <div className="text-[10px] text-muted-foreground font-mono truncate mt-0.5">
                                            {h.hive?.hive_code || h.hive_code ? `Hive ${h.hive?.hive_code || h.hive_code}` : 'Apiary harvest'}
                                            {h.batch_code ? ` · ${h.batch_code}` : ''}
                                        </div>
                                    </div>
                                    <span className="font-mono font-bold text-[#1B9157] dark:text-emerald-400 shrink-0 tabular-nums">
                                        {Number(h.quantity_kg ?? h.weight_kg ?? 0).toFixed(1)} kg
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Farmer's Traceability Batches */}
                <div className="p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                            <Database className="w-3.5 h-3.5" />
                            Individual Batches ({farmerBatches.length})
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                            {farmerBatches
                                .reduce((sum: number, b: any) => sum + (Number(b?.quantity_kg || 0) || 0), 0)
                                .toFixed(1)}{' '}
                            kg
                        </span>
                    </div>

                    {farmerBatches.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-4 text-center bg-muted/25 rounded-lg border border-dashed border-border">
                            No traceability batches linked to this farmer yet.
                        </p>
                    ) : (
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {farmerBatches.map((b: any, idx: number) => {
                                const isVerified = Boolean(b.block_hash) || String(b.status || '').toLowerCase() === 'verified';
                                return (
                                    <div
                                        key={b.id || b.batch_code || idx}
                                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-muted/35 hover:bg-amber-500/[0.06] border border-border/60 text-xs transition-colors"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => onViewBatch?.(b)}
                                            className="text-left min-w-0 flex-1"
                                        >
                                            <div className="flex items-center gap-1.5">
                                                <CheckCircle2
                                                    className={cn(
                                                        'w-3 h-3 shrink-0',
                                                        isVerified ? 'text-[#1B9157]' : 'text-amber-500',
                                                    )}
                                                />
                                                <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400 truncate hover:underline">
                                                    {b.batch_code || `Batch #${idx + 1}`}
                                                </span>
                                            </div>
                                            <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                                                {b.honey_type || 'Raw Honey'} · {safeFormatDate(b.harvest_date || b.h_date)}
                                            </div>
                                        </button>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="font-mono font-bold text-foreground tabular-nums">
                                                {Number(b.quantity_kg || 0).toFixed(1)} kg
                                            </span>
                                            {b.batch_code && (
                                                <button
                                                    type="button"
                                                    onClick={() => window.open(`/trace?code=${b.batch_code}`, '_blank')}
                                                    className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-[#1B9157]"
                                                    title="Open public traceability record"
                                                >
                                                    <Globe className="w-3 h-3" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
