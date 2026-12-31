import React from 'react';
import { useSettings } from '@/contexts/SettingsContext';
import { Sparkles, MapPin, Mic, Camera, MessageCircle, Cpu, X } from 'lucide-react';
import { motion } from 'framer-motion';

interface FirstStepsBannerProps {
    onTabChange: (tab: string) => void;
}

const FirstStepsBanner: React.FC<FirstStepsBannerProps> = ({ onTabChange }) => {
    const { showGuides, setShowGuides } = useSettings();
    const [, startTransition] = React.useTransition();

    if (!showGuides) return null;

    const handleActionClick = (tab: string) => {
        startTransition(() => {
            onTabChange(tab);
        });
    };

    const quickLinks = [
        { label: 'Connect WhatsApp (7AM Briefs)', tab: 'whatsapp', icon: MessageCircle },
        { label: 'Run 10s BeeSound Check', tab: 'sound', icon: Mic },
        { label: 'Scan Brood Frame (BeeVision)', tab: 'beevision-lab', icon: Camera },
        { label: 'Add Apiary & Weather', tab: 'places', icon: MapPin },
        { label: 'Pair IoT Sensor', tab: 'hive-health', icon: Cpu },
        { label: 'Ask Ceba AI', tab: 'assistant', icon: Sparkles },
    ];

    return (
        <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative p-4 sm:p-5 rounded-2xl border border-emerald-200/80 dark:border-emerald-500/25 bg-white dark:bg-card shadow-xs mb-5 overflow-hidden"
        >
            <button
                type="button"
                onClick={() => setShowGuides(false)}
                aria-label="Dismiss getting started guide"
                className="absolute top-3.5 right-3.5 w-7 h-7 rounded-lg bg-neutral-100 dark:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-neutral-200/70 dark:hover:bg-muted/80 transition-colors cursor-pointer"
            >
                <X className="w-3.5 h-3.5" />
            </button>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pr-8">
                <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-50 dark:bg-emerald-500/15 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                        <Sparkles className="w-3 h-3 text-[#1B9157] dark:text-emerald-400" />
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                            Getting Started
                        </span>
                    </div>
                    <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                        Welcome to BeeYield
                    </h2>
                    <p className="text-xs sm:text-sm text-muted-foreground max-w-xl leading-relaxed">
                        Set up your apiaries, sync live GPS microclimate weather, and monitor your colonies in real time.
                    </p>
                </div>

                <div className="flex flex-wrap gap-2">
                    {quickLinks.map((link) => (
                        <button
                            key={link.tab}
                            type="button"
                            onClick={() => handleActionClick(link.tab)}
                            className="group inline-flex items-center gap-1.5 px-3 py-2 bg-[#FAF8F3] dark:bg-muted/40 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-border hover:border-emerald-300 dark:hover:border-emerald-500/40 rounded-xl transition-all text-foreground cursor-pointer"
                        >
                            <link.icon className="w-3.5 h-3.5 text-[#1B9157] dark:text-emerald-400 shrink-0" />
                            <span className="text-xs font-semibold">{link.label}</span>
                        </button>
                    ))}
                </div>
            </div>
        </motion.div>
    );
};

export default FirstStepsBanner;
