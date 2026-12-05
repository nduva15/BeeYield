import React, { useEffect, useState } from 'react';
import {
    X,
    User,
    Mail,
    Phone,
    MapPin,
    Leaf,
    Database,
    History,
    Package,
    ShoppingBag,
    CheckCircle2,
    Clock,
    Globe,
    Edit,
    Sprout,
    ShieldCheck,
    ExternalLink,
    Calendar,
    Award,
    Compass,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    LinkedFarmerBundle,
    safeFormatDate,
    safeFormatDateTime,
} from '@/lib/adminFarmerLinkage';

interface FarmerProfileDrawerProps {
    farmer: LinkedFarmerBundle | null;
    open: boolean;
    onClose: () => void;
    onEditFarmer?: (rawFarmer: any) => void;
    onInspectBatch?: (batch: any) => void;
    onNavigateTab?: (tab: string) => void;
}

const occupationBadgeClass = (occ: string) => {
    if (occ === 'farmer') {
        return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    }
    if (occ === 'apiarist') {
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';
    }
    if (occ === 'pollination') {
        return 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30';
    }
    return 'bg-muted text-muted-foreground border-border';
};

export const FarmerProfileDrawer: React.FC<FarmerProfileDrawerProps> = ({
    farmer,
    open,
    onClose,
    onEditFarmer,
    onInspectBatch,
    onNavigateTab,
}) => {
    const [activeSection, setActiveSection] = useState<
        'account' | 'apiaries' | 'hives' | 'harvests' | 'batches'
    >('account');

    useEffect(() => {
        setActiveSection('account');
    }, [farmer?.id]);

    useEffect(() => {
        if (!open) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, onClose]);

    if (!open || !farmer) return null;

    const initials = farmer.name
        .split(/\s+/)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    const tabs = [
        { id: 'account' as const, label: 'Account & Profile', icon: User, count: null },
        { id: 'apiaries' as const, label: 'Apiaries', icon: MapPin, count: farmer.apiaries.length },
        { id: 'hives' as const, label: 'Hives', icon: Leaf, count: farmer.hives.length },
        { id: 'harvests' as const, label: 'Harvests', icon: History, count: farmer.harvests.length },
        { id: 'batches' as const, label: 'Batches', icon: Database, count: farmer.batches.length },
    ];

    return (
        <div
            className="fixed inset-0 z-50 flex justify-end bg-background/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={onClose}
        >
            <aside
                className="w-full max-w-2xl h-full bg-card border-l border-border shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-6 py-5 border-b border-border bg-muted/20 flex items-start justify-between gap-4 shrink-0">
                    <div className="flex items-start gap-3.5 min-w-0">
                        {farmer.avatarUrl ? (
                            <img
                                src={farmer.avatarUrl}
                                alt={farmer.name}
                                className="w-12 h-12 rounded-xl object-cover border border-border shrink-0"
                            />
                        ) : (
                            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[#f59e0b] flex items-center justify-center font-bold text-base shrink-0">
                                {initials || 'BP'}
                            </div>
                        )}
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-lg font-bold text-foreground tracking-tight truncate">
                                    {farmer.name}
                                </h2>
                                <Badge
                                    variant="outline"
                                    className={cn(
                                        'text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md',
                                        occupationBadgeClass(farmer.occupation),
                                    )}
                                >
                                    {farmer.occupationLabel}
                                </Badge>
                                {farmer.verificationStatus === 'verified' ? (
                                    <Badge
                                        variant="outline"
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                    >
                                        <ShieldCheck className="w-3 h-3 mr-1" /> Verified
                                    </Badge>
                                ) : (
                                    <Badge
                                        variant="outline"
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                    >
                                        <Clock className="w-3 h-3 mr-1" /> Pending
                                    </Badge>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1">
                                {farmer.email && (
                                    <span className="inline-flex items-center gap-1 truncate">
                                        <Mail className="w-3 h-3 text-[#f59e0b]" /> {farmer.email}
                                    </span>
                                )}
                                {farmer.phone && (
                                    <span className="inline-flex items-center gap-1 font-mono">
                                        <Phone className="w-3 h-3 text-[#f59e0b]" /> {farmer.phone}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        {onEditFarmer && farmer.rawFarmer && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-8 px-2.5 rounded-lg text-xs font-semibold border-border"
                                onClick={() => onEditFarmer(farmer.rawFarmer)}
                            >
                                <Edit className="w-3.5 h-3.5 mr-1.5" /> Edit
                            </Button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close farmer profile"
                            className="w-8 h-8 rounded-lg border border-border bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Linked KPI Strip */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 px-6 py-3.5 border-b border-border bg-background/60 shrink-0">
                    <div className="rounded-lg border border-border bg-card px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Apiaries</p>
                        <p className="text-base font-bold text-foreground tabular-nums mt-0.5">{farmer.apiaries.length}</p>
                    </div>
                    <div className="rounded-lg border border-border bg-card px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Hives</p>
                        <p className="text-base font-bold text-foreground tabular-nums mt-0.5">{farmer.hives.length}</p>
                    </div>
                    <div className="rounded-lg border border-border bg-card px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Yield</p>
                        <p className="text-base font-bold text-[#f59e0b] tabular-nums mt-0.5">
                            {farmer.totalHarvestKg.toFixed(1)} kg
                        </p>
                    </div>
                    <div className="rounded-lg border border-border bg-card px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Harvests</p>
                        <p className="text-base font-bold text-foreground tabular-nums mt-0.5">{farmer.harvests.length}</p>
                    </div>
                    <div className="rounded-lg border border-border bg-card px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Batches</p>
                        <p className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                            {farmer.batches.length}
                        </p>
                    </div>
                    <div className="rounded-lg border border-border bg-card px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Acres</p>
                        <p className="text-base font-bold text-foreground tabular-nums mt-0.5">
                            {farmer.acres > 0 ? farmer.acres : '—'}
                        </p>
                    </div>
                </div>

                {/* Section Tabs */}
                <div className="px-6 py-2.5 border-b border-border bg-muted/15 flex items-center gap-1.5 overflow-x-auto shrink-0">
                    {tabs.map((t) => {
                        const Icon = t.icon;
                        const active = activeSection === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setActiveSection(t.id)}
                                className={cn(
                                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap border',
                                    active
                                        ? 'bg-amber-500/15 border-amber-500/35 text-foreground'
                                        : 'bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/60',
                                )}
                            >
                                <Icon className={cn('w-3.5 h-3.5', active ? 'text-[#f59e0b]' : 'text-muted-foreground')} />
                                <span>{t.label}</span>
                                {t.count !== null && (
                                    <span
                                        className={cn(
                                            'px-1.5 py-0.2 rounded-md text-[10px] tabular-nums font-bold',
                                            active ? 'bg-amber-500/20 text-[#f59e0b]' : 'bg-muted text-muted-foreground',
                                        )}
                                    >
                                        {t.count}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-5">
                    {activeSection === 'account' && (
                        <>
                            <div className="rounded-xl border border-border bg-background/50 p-4 space-y-3">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-[#f59e0b] flex items-center gap-1.5">
                                    <User className="w-3.5 h-3.5" /> Linked Account & Onboarding Details
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Account ID</p>
                                        <p className="font-mono text-[11px] text-foreground truncate mt-0.5" title={farmer.userId || farmer.id}>
                                            {farmer.userId || farmer.id}
                                        </p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Auth Provider & Role</p>
                                        <p className="font-semibold text-foreground mt-0.5 capitalize">
                                            {farmer.provider} · {farmer.role}
                                        </p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Farm / Operation Name</p>
                                        <p className="font-semibold text-foreground mt-0.5">{farmer.farmName || '—'}</p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Location / Region</p>
                                        <p className="font-semibold text-foreground mt-0.5">{farmer.locationDisplay}</p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">National ID / Partner Code</p>
                                        <p className="font-mono text-foreground mt-0.5">
                                            {farmer.idNumber || farmer.farmerCode || '—'}
                                        </p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Referral / Heard From</p>
                                        <p className="font-semibold text-foreground mt-0.5">{farmer.heardFrom || '—'}</p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Joined Platform</p>
                                        <p className="font-semibold text-foreground tabular-nums mt-0.5 flex items-center gap-1">
                                            <Calendar className="w-3 h-3 text-muted-foreground" />
                                            {safeFormatDate(farmer.createdAt)}
                                        </p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Last Sign-In & Onboarding</p>
                                        <p className="font-semibold text-foreground tabular-nums mt-0.5">
                                            {farmer.lastSignInAt ? safeFormatDateTime(farmer.lastSignInAt) : '—'}
                                        </p>
                                        <span className="text-[10px] text-muted-foreground">
                                            Onboarding: {farmer.onboardingCompleted ? 'Completed' : 'In progress'}
                                        </span>
                                    </div>
                                </div>

                                {farmer.story && (
                                    <div className="p-3 rounded-lg bg-card border border-border">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase mb-1">Partner Story / Bio</p>
                                        <p className="text-xs text-foreground/90 leading-relaxed">{farmer.story}</p>
                                    </div>
                                )}
                            </div>

                            {/* Linked Shop Orders if any */}
                            <div className="rounded-xl border border-border bg-background/50 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#f59e0b] flex items-center gap-1.5">
                                        <ShoppingBag className="w-3.5 h-3.5" /> Linked Shop Orders ({farmer.orders.length})
                                    </h3>
                                    {farmer.totalOrdersKes > 0 && (
                                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                            Total: KES {farmer.totalOrdersKes.toLocaleString()}
                                        </span>
                                    )}
                                </div>
                                {farmer.orders.length === 0 ? (
                                    <p className="text-xs text-muted-foreground py-2">
                                        No shop orders matched to this account email.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {farmer.orders.slice(0, 6).map((o: any, idx: number) => (
                                            <div
                                                key={o.id || idx}
                                                className="flex items-center justify-between p-2.5 rounded-lg bg-card border border-border text-xs"
                                            >
                                                <div>
                                                    <p className="font-mono font-bold text-foreground">
                                                        {o.order_number || `BY-${String(o.id || '').slice(0, 8)}`}
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground">
                                                        {safeFormatDate(o.created_at)} · {o.items?.length || 0} items
                                                    </p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-bold text-foreground tabular-nums">
                                                        KES {Number(o.total_amount ?? o.total_kes ?? 0).toLocaleString()}
                                                    </p>
                                                    <Badge variant="outline" className="text-[10px] capitalize mt-0.5">
                                                        {o.status || 'pending'}
                                                    </Badge>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {activeSection === 'apiaries' && (
                        <div className="space-y-3">
                            {farmer.apiaries.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-border p-8 text-center">
                                    <MapPin className="w-7 h-7 text-muted-foreground/40 mx-auto mb-2" />
                                    <p className="text-sm font-semibold text-foreground">No linked apiaries yet</p>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Apiaries registered by this partner will appear here automatically.
                                    </p>
                                </div>
                            ) : (
                                farmer.apiaries.map((ap: any) => {
                                    const siteHives = farmer.hives.filter((h: any) => String(h.apiary_id) === String(ap.id));
                                    return (
                                        <div
                                            key={ap.id}
                                            className="rounded-xl border border-border bg-background/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                        >
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold text-sm text-foreground truncate">{ap.name}</span>
                                                    <Badge
                                                        variant="outline"
                                                        className={cn(
                                                            'text-[10px] uppercase font-semibold',
                                                            String(ap.status || 'active').toLowerCase() === 'active'
                                                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                                                : 'bg-muted text-muted-foreground',
                                                        )}
                                                    >
                                                        {ap.status || 'active'}
                                                    </Badge>
                                                </div>
                                                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                                    <MapPin className="w-3 h-3 text-[#f59e0b]" />
                                                    {ap.location_display || [ap.location_name, ap.county, ap.region].filter(Boolean).join(', ') || 'Location not set'}
                                                </p>
                                                {(ap.latitude && ap.longitude) && (
                                                    <a
                                                        href={`https://www.google.com/maps?q=${ap.latitude},${ap.longitude}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-400 hover:underline"
                                                    >
                                                        <Compass className="w-3 h-3" />
                                                        {Number(ap.latitude).toFixed(4)}, {Number(ap.longitude).toFixed(4)}
                                                    </a>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-3 shrink-0">
                                                <div className="text-right">
                                                    <p className="text-sm font-bold text-foreground tabular-nums">
                                                        {siteHives.length || ap.hive_count || 0} hives
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground tabular-nums">
                                                        {Number(ap.acres ?? ap.size_acres ?? 0) > 0
                                                            ? `${Number(ap.acres ?? ap.size_acres)} acres`
                                                            : ap.apiary_type || 'Permanent'}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}

                    {activeSection === 'hives' && (
                        <div className="space-y-2.5">
                            {farmer.hives.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-border p-8 text-center">
                                    <Leaf className="w-7 h-7 text-muted-foreground/40 mx-auto mb-2" />
                                    <p className="text-sm font-semibold text-foreground">No linked hives yet</p>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Hives deployed across this partner&apos;s apiaries will sync here automatically.
                                    </p>
                                </div>
                            ) : (
                                <div className="rounded-xl border border-border overflow-hidden">
                                    <table className="w-full text-xs text-left">
                                        <thead className="bg-muted/40 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                                            <tr>
                                                <th className="px-3.5 py-2.5 font-semibold">Hive Code</th>
                                                <th className="px-3.5 py-2.5 font-semibold">Apiary</th>
                                                <th className="px-3.5 py-2.5 font-semibold">Type</th>
                                                <th className="px-3.5 py-2.5 font-semibold">Status</th>
                                                <th className="px-3.5 py-2.5 font-semibold text-right">Installed</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/60">
                                            {farmer.hives.map((h: any) => (
                                                <tr key={h.id} className="hover:bg-muted/20">
                                                    <td className="px-3.5 py-2.5 font-mono font-bold text-[#f59e0b]">
                                                        {h.hive_code || h.name || String(h.id).slice(0, 8)}
                                                    </td>
                                                    <td className="px-3.5 py-2.5 text-foreground font-medium">
                                                        {h.apiary_name || h.apiary?.name || '—'}
                                                    </td>
                                                    <td className="px-3.5 py-2.5 text-muted-foreground">
                                                        {h.hive_type || h.type || 'Langstroth'}
                                                    </td>
                                                    <td className="px-3.5 py-2.5">
                                                        <Badge
                                                            variant="outline"
                                                            className={cn(
                                                                'text-[10px] font-semibold uppercase',
                                                                String(h.status || 'active').toLowerCase().includes('active')
                                                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                                                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
                                                            )}
                                                        >
                                                            {h.status || 'Active'}
                                                        </Badge>
                                                    </td>
                                                    <td className="px-3.5 py-2.5 text-right text-muted-foreground tabular-nums">
                                                        {safeFormatDate(h.installation_date || h.created_at)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {activeSection === 'harvests' && (
                        <div className="space-y-2.5">
                            {farmer.harvests.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-border p-8 text-center">
                                    <History className="w-7 h-7 text-muted-foreground/40 mx-auto mb-2" />
                                    <p className="text-sm font-semibold text-foreground">No linked harvests yet</p>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Every honey extraction logged by this farmer will appear here.
                                    </p>
                                </div>
                            ) : (
                                <div className="rounded-xl border border-border overflow-hidden">
                                    <table className="w-full text-xs text-left">
                                        <thead className="bg-muted/40 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                                            <tr>
                                                <th className="px-3.5 py-2.5 font-semibold">Date</th>
                                                <th className="px-3.5 py-2.5 font-semibold">Hive / Apiary</th>
                                                <th className="px-3.5 py-2.5 font-semibold">Variety / Batch</th>
                                                <th className="px-3.5 py-2.5 font-semibold text-right">Yield</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/60">
                                            {farmer.harvests.map((hr: any) => (
                                                <tr key={hr.id} className="hover:bg-muted/20">
                                                    <td className="px-3.5 py-2.5 font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                                                        {safeFormatDate(hr.harvest_date || hr.date)}
                                                    </td>
                                                    <td className="px-3.5 py-2.5">
                                                        <p className="font-semibold text-foreground">
                                                            {hr.hive_code || hr.hive?.hive_code || '—'}
                                                        </p>
                                                        {hr.apiary_name && (
                                                            <p className="text-[10px] text-muted-foreground">{hr.apiary_name}</p>
                                                        )}
                                                    </td>
                                                    <td className="px-3.5 py-2.5">
                                                        <p className="text-foreground font-medium">{hr.honey_type || 'Raw Honey'}</p>
                                                        {hr.batch_code && (
                                                            <span className="font-mono text-[10px] text-[#f59e0b]">
                                                                {hr.batch_code}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-3.5 py-2.5 text-right font-bold text-foreground tabular-nums whitespace-nowrap">
                                                        {Number(hr.quantity_kg ?? hr.weight_kg ?? 0).toFixed(1)} kg
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {activeSection === 'batches' && (
                        <div className="space-y-2.5">
                            {farmer.batches.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-border p-8 text-center">
                                    <Database className="w-7 h-7 text-muted-foreground/40 mx-auto mb-2" />
                                    <p className="text-sm font-semibold text-foreground">No traceability batches linked</p>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Verified honey batches produced by this partner will appear here.
                                    </p>
                                </div>
                            ) : (
                                farmer.batches.map((b: any, idx: number) => (
                                    <div
                                        key={b.id || b.batch_code || idx}
                                        className="rounded-xl border border-border bg-background/60 p-3.5 flex items-center justify-between gap-3 hover:border-amber-500/40 transition-colors"
                                    >
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                                <span className="font-mono font-bold text-xs text-foreground truncate">
                                                    {b.batch_code || 'BATCH'}
                                                </span>
                                                <Badge variant="outline" className="text-[10px]">
                                                    {b.honey_type || 'Raw Honey'}
                                                </Badge>
                                            </div>
                                            <p className="text-[11px] text-muted-foreground mt-1">
                                                {safeFormatDate(b.harvest_date || b.h_date)} ·{' '}
                                                <span className="font-semibold text-foreground tabular-nums">
                                                    {Number(b.quantity_kg || 0).toFixed(1)} kg
                                                </span>
                                                {b.hive_code && b.hive_code !== 'N/A' ? ` · Hive ${b.hive_code}` : ''}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            {onInspectBatch && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 px-2.5 rounded-lg text-[11px] font-semibold"
                                                    onClick={() => onInspectBatch(b)}
                                                >
                                                    <Award className="w-3 h-3 mr-1 text-[#f59e0b]" /> Inspect
                                                </Button>
                                            )}
                                            {b.batch_code && (
                                                <Button
                                                    size="icon"
                                                    variant="outline"
                                                    className="h-7 w-7 rounded-lg"
                                                    title="Open public traceability record"
                                                    onClick={() => window.open(`/trace?code=${b.batch_code}`, '_blank')}
                                                >
                                                    <ExternalLink className="w-3.5 h-3.5 text-[#f59e0b]" />
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>

                {/* Footer Quick Links */}
                {onNavigateTab && (
                    <div className="px-6 py-3 border-t border-border bg-muted/20 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <span className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                            <Sprout className="w-3.5 h-3.5 text-emerald-500" />
                            Live relational view synced across BeeYield tables
                        </span>
                        <div className="flex items-center gap-2">
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2.5 text-[11px] rounded-lg"
                                onClick={() => {
                                    onClose();
                                    onNavigateTab('harvests');
                                }}
                            >
                                All Harvests
                            </Button>
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2.5 text-[11px] rounded-lg"
                                onClick={() => {
                                    onClose();
                                    onNavigateTab('batches');
                                }}
                            >
                                All Batches
                            </Button>
                        </div>
                    </div>
                )}
            </aside>
        </div>
    );
};

export default FarmerProfileDrawer;
