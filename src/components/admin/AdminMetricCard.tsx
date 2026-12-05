import React from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';

interface MetricCardProps {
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
                'rounded-xl border border-border bg-card shadow-sm p-5 flex flex-col justify-between h-full transition-all duration-200 hover:border-primary/60 hover:shadow-md relative overflow-hidden',
                className,
            )}
        >
            <div className="flex justify-between items-start gap-3">
                <div className="p-2.5 bg-amber-500/10 rounded-lg text-[#f59e0b] border border-amber-500/20">
                    <Icon className="w-4 h-4" />
                </div>
                {trend && (
                    <div
                        className={cn(
                            'flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border',
                            trendDirection === 'up'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : 'bg-destructive/10 text-destructive border-destructive/20',
                        )}
                    >
                        {trendDirection === 'up' ? (
                            <TrendingUp className="w-3 h-3" />
                        ) : (
                            <TrendingDown className="w-3 h-3" />
                        )}
                        {trend}
                    </div>
                )}
            </div>

            <div className="mt-4">
                <h3 className="text-2xl font-bold tracking-tight text-foreground leading-none">
                    {value}
                </h3>
                <p className="text-[11px] font-semibold text-muted-foreground mt-2 truncate">
                    {description || title}
                </p>
            </div>
        </div>
    );
};

export default AdminMetricCard;
