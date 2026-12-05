import React from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';
import { glass } from '@/components/beeyield/GlassTheme';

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
                glass.statCard,
                'p-4 sm:p-5 flex flex-col justify-between h-full',
                className,
            )}
        >
            <div className="flex justify-between items-center gap-2 mb-3">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200 border border-border/70 bg-muted/40 group-hover:border-amber-500/30 group-hover:bg-amber-500/10 text-[#f59e0b]">
                    <Icon className="w-4 h-4" />
                </div>
                {trend ? (
                    <div
                        className={cn(
                            'flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border',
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
                ) : (
                    <p className={cn(glass.microLabel, 'text-right truncate')}>
                        {title || description}
                    </p>
                )}
            </div>

            <div>
                <h3 className="text-2xl font-extrabold font-display tabular-nums tracking-tight text-foreground leading-none truncate">
                    {value}
                </h3>
                <p className="text-xs font-medium text-muted-foreground mt-2 truncate">
                    {description || title}
                </p>
            </div>
        </div>
    );
};

export default AdminMetricCard;
