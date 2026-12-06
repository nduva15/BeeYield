/**
 * Bright & Compact — BeeYield Design System
 * Modernized for Theme Reactivity (Light/Dark).
 */
import React from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon, X, Trash2, AlertTriangle, Info, Check, RefreshCw, Hexagon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { humanizeKeyLabel } from '@/lib/plainEnglish';

function humanizeLabel(input?: string) {
    return humanizeKeyLabel(input);
}

/* ─── Reactive Shared Class Tokens ─── */
export const glass = {
    /** The outermost page wrapper */
    page: 'bg-background min-h-screen p-3 sm:p-5 md:p-6 space-y-4 sm:space-y-6 pb-16 sm:pb-20 animate-in fade-in duration-300 relative overflow-hidden',

    /** Primary Card */
    card: 'rounded-2xl border border-border/80 bg-card/95 shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:shadow-md hover:border-amber-500/40 transition-all duration-200 overflow-hidden relative group',

    /** Section wrapper */
    section: 'rounded-2xl border border-border/80 bg-card/95 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden relative',

    /** Section Header Area */
    sectionHeader: 'px-5 py-4 border-b border-border/70 bg-muted/35 flex flex-wrap justify-between items-center gap-3',

    /** Filter Bar */
    filterBar: 'rounded-2xl border border-border/80 bg-card/95 shadow-xs p-2.5 sm:p-3.5 transition-all duration-200 flex flex-wrap items-center gap-2 sm:gap-3 w-full max-w-full',

    /** Stat Card */
    statCard: 'rounded-2xl border border-border/80 bg-card/95 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all duration-200 group overflow-hidden relative hover:border-[#1B9157]/50 hover:shadow-md',

    /** Modal overlay */
    modalOverlay: 'fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-background/40 backdrop-blur-sm',

    /** Modal body */
    modalCard: 'rounded-2xl border border-border bg-card shadow-2xl overflow-hidden max-w-2xl w-full relative',

    /** Primary Button */
    btnPrimary: 'h-9 px-3.5 sm:px-4 rounded-xl bg-[#1B9157] hover:bg-[#157a48] active:bg-[#11653b] text-white text-xs sm:text-sm font-bold shadow-sm hover:shadow-md transition-all active:scale-[0.98] gap-2 inline-flex items-center justify-center border border-[#1B9157]/40 whitespace-nowrap max-w-full select-none',

    /** Secondary Button */
    btnSecondary: 'h-9 px-3 sm:px-4 rounded-xl bg-card border border-border/80 text-foreground hover:bg-muted/60 hover:border-[#1B9157]/40 transition-all text-xs sm:text-sm font-semibold inline-flex items-center gap-2 justify-center whitespace-nowrap max-w-full select-none shadow-xs',

    /** Form Input */
    input: 'h-9 rounded-xl border border-border/80 bg-background text-sm text-foreground transition-all focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500/60 px-3 placeholder:text-muted-foreground/50 shadow-xs',

    /** Select Trigger */
    select: 'h-9 rounded-xl border border-border/80 bg-background text-sm text-foreground focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500/60 px-3 shadow-xs',

    /** Select Dropdown */
    selectContent: 'rounded-xl border border-neutral-200/90 bg-white text-neutral-900 shadow-2xl p-1.5 min-w-[180px]',

    /** Table styles */
    table: 'rounded-2xl border border-border/80 bg-card/95 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden relative',
    tableHead: 'bg-amber-500/[0.07] dark:bg-amber-500/10 text-[11px] font-bold uppercase tracking-wider text-muted-foreground h-10 px-4 border-b border-border/80',
    tableRow: 'even:bg-muted/20 hover:bg-amber-500/[0.06] transition-colors duration-150 border-b border-border/50 last:border-0 group/row text-foreground h-12',

    /** Compact status badge */
    badge: 'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border border-amber-500/30 bg-amber-500/10 text-foreground',

    /** Micro label */
    microLabel: 'text-[11px] font-bold uppercase tracking-wider text-muted-foreground/85',

    /** Section Title */
    sectionTitle: 'text-lg sm:text-xl font-extrabold font-display text-foreground tracking-tight',

    /** Loading skeleton */
    skeleton: 'bg-muted/70 animate-pulse rounded-2xl overflow-hidden',

    /** Empty state container */
    emptyState: 'flex flex-col items-center justify-center p-6 sm:p-10 text-center space-y-3 rounded-2xl border border-dashed border-border bg-muted/15',
} as const;


/* ─── Page Header Component ─── */
interface PageHeaderProps {
    icon: LucideIcon;
    label?: string;
    title: React.ReactNode;
    subtitle?: string;
    actions?: React.ReactNode;
    action?: React.ReactNode;
    color?: string;
    bg?: string;
    borderColor?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
    icon: Icon,
    label,
    title,
    subtitle,
    actions,
    action,
    color = "text-primary",
    bg = "bg-primary/10",
    borderColor = "border-primary/20"
}) => {
    const headerActions = actions || action;
    const displayLabel = humanizeLabel(label || 'BeeYield AI');

    return (
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b border-border relative mb-5 sm:mb-6">
            <div className="space-y-1.5 min-w-0">
                <div className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border", bg, color, borderColor)}>
                    <Icon className="w-3 h-3 shrink-0" />
                    {displayLabel}
                </div>
                <h1 className={cn(glass.sectionTitle, 'mt-1 text-base sm:text-lg')}>
                    {typeof title === 'string' ? (
                        <span>{title}</span>
                    ) : (
                        title
                    )}
                </h1>
                {subtitle && (
                    <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl leading-relaxed">
                        {subtitle}
                    </p>
                )}
            </div>
            {headerActions && (
                <div className="flex flex-wrap items-center gap-2 relative z-10 w-full lg:w-auto">
                    {headerActions}
                </div>
            )}
        </div>
    );
};


/* ─── Stat Card Component ─── */
interface GlassStatCardProps {
    label: string;
    value: string | number;
    icon: LucideIcon;
    index?: number;
    color?: string;
}

export const GlassStatCard: React.FC<GlassStatCardProps> = ({ label, value, icon: Icon, index = 0, color = "text-primary" }) => (
    <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: index * 0.035, duration: 0.25 }}
        className="group"
    >
        <div className={glass.statCard}>
            <div className="p-3.5 sm:p-5 relative z-10 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
                    <div className={cn("w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 border border-border/70 bg-muted/40 group-hover:border-[#1B9157]/35 group-hover:bg-[#1B9157]/10")}>
                        <Icon className={cn("w-4 h-4", color)} />
                    </div>
                    <p className={cn(glass.microLabel, "text-right truncate")}>{humanizeLabel(label)}</p>
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold font-display text-foreground tabular-nums tracking-tight leading-none truncate">
                    {value}
                </h3>
            </div>
        </div>
    </motion.div>
);


/* ─── Modal Component ─── */
interface GlassModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    subtitle?: string;
    children: React.ReactNode;
    maxWidth?: string;
    hideClose?: boolean;
    preventClose?: boolean;
}

export const GlassModal: React.FC<GlassModalProps> = ({
    isOpen,
    onClose,
    title,
    subtitle,
    children,
    maxWidth = 'max-w-md',
    hideClose = false,
    preventClose = false
}) => {
    return (
        <AnimatePresence>
            {isOpen && (
                <div
                    className={cn(glass.modalOverlay)}
                    onClick={(e) => {
                        if (!preventClose && e.target === e.currentTarget) onClose();
                    }}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        className={cn(glass.modalCard, maxWidth)}
                        onClick={e => e.stopPropagation()}
                    >
                        {/* ── Header ── */}
                        <div className="px-6 py-5 border-b border-border bg-muted/10 flex justify-between items-center relative z-10">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/20 shadow-sm">
                                    <div className="w-4 h-4 text-primary"><Hexagon className="w-full h-full" /></div>
                                </div>
                                <div className="space-y-0.5">
                                    <h2 className="text-[10px] font-black text-foreground uppercase tracking-widest">{title}</h2>
                                    {subtitle && <p className="text-[8px] font-bold text-primary">{subtitle}</p>}
                                </div>
                            </div>
                            {!hideClose && (
                                <button
                                    onClick={onClose}
                                    className="w-8 h-8 rounded-lg bg-card border border-border flex items-center justify-center hover:bg-accent/10 transition-all"
                                    aria-label="Close"
                                    title="Close"
                                >
                                    <X className="w-4 h-4 text-muted-foreground" />
                                </button>
                            )}
                        </div>

                        {/* ── Content ── */}
                        <div className="p-6 relative z-10">
                            {children}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
};

interface GlassConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'danger' | 'warning' | 'info';
    isLoading?: boolean;
}

export const GlassConfirmModal: React.FC<GlassConfirmModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    variant = 'danger',
    isLoading = false
}) => {
    const variantConfig = {
        danger: {
            icon: Trash2,
            iconClass: 'text-red-500 bg-red-500/10 border-red-500/20',
            btnClass: 'bg-red-500 text-white hover:bg-red-600 shadow-red-500/20'
        },
        warning: {
            icon: AlertTriangle,
            iconClass: 'text-primary bg-primary/10 border-primary/20',
            btnClass: 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-primary/20'
        },
        info: {
            icon: Info,
            iconClass: 'text-blue-500 bg-blue-500/10 border-blue-500/20',
            btnClass: 'bg-blue-500 text-white hover:bg-blue-600 shadow-blue-500/20'
        }
    };

    const config = variantConfig[variant];
    const Icon = config.icon;

    return (
        <GlassModal
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            maxWidth="max-w-md"
            hideClose
        >
            <div className="space-y-6">
                <div className="flex gap-4">
                    <div className={cn("w-12 h-12 rounded-2xl flex items-center justify-center border shrink-0 shadow-sm", config.iconClass)}>
                        <Icon className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 pt-1">
                        <p className="text-[11px] font-bold text-muted-foreground leading-relaxed">
                            {message}
                        </p>
                    </div>
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t border-border">
                    <button
                        onClick={onClose}
                        className={cn(glass.btnSecondary, "h-11 px-6 text-[9px] font-black")}
                        disabled={isLoading}
                    >
                        {cancelLabel}
                    </button>
                    <button
                        onClick={onConfirm}
                        disabled={isLoading}
                        className={cn(
                            "h-11 px-8 rounded-xl font-black text-[9px] transition-all flex items-center gap-2 shadow-xl",
                            config.btnClass,
                            isLoading && "opacity-50 cursor-not-allowed"
                        )}
                    >
                        {isLoading ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <Check className="w-3.5 h-3.5" />
                        )}
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </GlassModal>
    );
};

