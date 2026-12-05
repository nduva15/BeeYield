import React from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';

interface AdminStatsCardProps {
    title: string;
    value: string;
    subtitle?: string;
    trend?: {
        value: string;
        isPositive: boolean;
    };
    icon?: LucideIcon;
    iconBgColor?: string;
    className?: string;
    size?: 'sm' | 'md' | 'lg';
}

const AdminStatsCard: React.FC<AdminStatsCardProps> = ({
    title,
    value,
    subtitle,
    trend,
    icon: Icon,
    iconBgColor = 'bg-amber-500',
    className,
    size = 'md'
}) => {
    return (
        <div className={cn(
            "bg-card rounded-xl p-5 shadow-sm border border-border hover:border-primary/60 transition-all",
            className
        )}>
            <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        {title}
                    </p>
                    <p className={cn(
                        "font-bold text-foreground",
                        size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl' : 'text-2xl'
                    )}>
                        {value}
                    </p>
                    {subtitle && (
                        <p className="text-xs text-muted-foreground">{subtitle}</p>
                    )}
                    {trend && (
                        <div className="flex items-center gap-1.5 mt-2">
                            <div className={cn(
                                "flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium",
                                trend.isPositive
                                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    : "bg-destructive/10 text-destructive"
                            )}>
                                {trend.isPositive ? (
                                    <TrendingUp className="w-3 h-3" />
                                ) : (
                                    <TrendingDown className="w-3 h-3" />
                                )}
                                {trend.value}
                            </div>
                        </div>
                    )}
                </div>
                {Icon && (
                    <div className={cn(
                        "w-12 h-12 rounded-xl flex items-center justify-center",
                        iconBgColor
                    )}>
                        <Icon className="w-6 h-6 text-white" />
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminStatsCard;
