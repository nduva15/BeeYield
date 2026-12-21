import React from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';
import { ADMIN_CARD_CLASS } from './AdminUiPrimitives';

export interface MetricCardProps {
    title?: string;
    value: string | number;
    trend?: string;
    trendDirection?: 'up' | 'down';
    description: string;
    icon: LucideIcon;
    className?: string;
}

const AdminMetricCard: React.FC<MetricCardProps> = ({
    title,
    value,
    trend,
    trendDirection = 'up',
    description,
    icon: Icon,
    className,
}) => {
    return (
        <div
            className={cn(
                ADMIN_CARD_CLASS,
                'p-4 sm:p-5 flex flex-col justify-between gap-3 h-full transition-colors hover:border-stone-300/90 dark:hover:border-stone-700',
                className,
            )}
        >
            <div className="flex items-center justify-between gap-2">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-emerald-200/70 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                    <Icon className="w-4 h-4" />
                </div>
                {trend ? (
                    <span
                        className={cn(
                            'inline-flex items-center gap-1 text-[11px] font-semibold tracking-tight px-2 py-0.5 rounded-full border tabular-nums',
                            trendDirection === 'up'
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30'
                                : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-500/30',
                        )}
                    >
                        {trendDirection === 'up' ? (
                            <TrendingUp className="w-3 h-3 shrink-0" />
                        ) : (
                            <TrendingDown className="w-3 h-3 shrink-0" />
                        )}
                        {trend}
                    </span>
                ) : title ? (
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 text-right truncate">
                        {title}
                    </span>
                ) : null}
            </div>

            <div>
                <h3 className="text-2xl font-bold tracking-tight tabular-nums text-stone-900 dark:text-stone-100 leading-none truncate">
                    {value}
                </h3>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-1.5 truncate">
                    {description || title}
                </p>
            </div>
        </div>
    );
};

export default AdminMetricCard;
