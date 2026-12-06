import React from 'react';
import { motion } from 'framer-motion';
import { X, Database, Image as ImageIcon, Globe, Shield, Microscope, Bug, Home } from 'lucide-react';
import Logo from "@/assets/Logo.png";

interface AboutBeeYieldProps {
    onClose: () => void;
}

const StatCard = ({ icon: Icon, value, label }: { icon: any; value: string; label: string }) => (
    <div className="bg-card p-3.5 sm:p-4 rounded-2xl border border-border shadow-xs flex flex-col items-center text-center group hover:border-[#1B9157]/40 transition-all duration-200 min-w-0">
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#1B9157]/10 border border-[#1B9157]/20 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform shrink-0">
            <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-[#1B9157]" />
        </div>
        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-foreground tracking-tight mb-0.5 truncate max-w-full">
            {value}
        </div>
        <div className="text-[10px] font-semibold text-muted-foreground tracking-wide leading-tight">
            {label}
        </div>
    </div>
);

const CapabilityCard = ({ icon: Icon, title, description }: { icon: any; title: string; description: string }) => (
    <div className="flex gap-3 p-3.5 rounded-xl border border-border/70 bg-muted/20 hover:bg-[#1B9157]/[0.05] hover:border-[#1B9157]/30 transition-all group min-w-0">
        <div className="w-9 h-9 rounded-xl bg-card flex items-center justify-center shadow-xs border border-border group-hover:border-[#1B9157]/30 flex-shrink-0">
            <Icon className="w-4 h-4 text-[#1B9157]" />
        </div>
        <div className="flex flex-col gap-0.5 min-w-0">
            <h4 className="text-xs font-bold tracking-tight text-foreground">{title}</h4>
            <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
        </div>
    </div>
);

export const AboutBeeYield: React.FC<AboutBeeYieldProps> = ({ onClose }) => {
    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="w-[calc(100vw-1.5rem)] sm:w-full max-w-3xl max-h-[88dvh] overflow-y-auto custom-scroll bg-card rounded-2xl sm:rounded-3xl shadow-2xl border border-border relative p-4 sm:p-8"
        >
            <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="absolute top-4 right-4 sm:top-6 sm:right-6 w-9 h-9 rounded-xl border border-border bg-background hover:bg-muted flex items-center justify-center transition-all text-muted-foreground hover:text-foreground z-10"
            >
                <X className="w-4 h-4" />
            </button>

            <div className="flex flex-col gap-6 sm:gap-8">
                {/* Header */}
                <div className="flex flex-col items-start gap-3 pr-10">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#1B9157]/10 border border-[#1B9157]/20 p-2 flex items-center justify-center shrink-0">
                            <img src={Logo} alt="BeeYield" className="w-full h-full object-contain" />
                        </div>
                        <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight leading-none">
                            About BeeYield
                        </h2>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        BeeYield is a multi-tenant apiculture management and diagnostics platform powered by CEBA AI, live Open-Meteo weather feeds, acoustic spectral analysis, and private per-account hive &amp; harvest ledgers.
                    </p>
                </div>

                {/* Verified System Specs */}
                <div className="space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="h-px flex-1 bg-border" />
                        <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#1B9157]">
                            Live Platform Specs
                        </h3>
                        <div className="h-px flex-1 bg-border" />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
                        <StatCard icon={Bug} value="25" label="Diseases & Pests Indexed" />
                        <StatCard icon={Shield} value="16" label="Biosecurity Triggers" />
                        <StatCard icon={Microscope} value="128-Mel" label="On-Device Sound DSP" />
                        <StatCard icon={Hexagon} value="34.5–35.5°C" label="Brood Target Band" />
                        <StatCard icon={Globe} value="10 min" label="Open-Meteo Weather Sync" />
                        <StatCard icon={Home} value="Per-User" label="RLS Isolated Ledgers" />
                    </div>
                </div>

                {/* Capabilities */}
                <div className="space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="h-px flex-1 bg-border" />
                        <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#1B9157]">
                            Capabilities
                        </h3>
                        <div className="h-px flex-1 bg-border" />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <CapabilityCard
                            icon={Database}
                            title="CEBA AI Engine"
                            description="Structured apiculture diagnostics, IPM protocols, and honey grading grounded in your own apiary records."
                        />
                        <CapabilityCard
                            icon={ImageIcon}
                            title="Comb & Sound Analysis"
                            description="Upload comb photos or run browser-based 128-Mel acoustic checks for colony stress cues."
                        />
                        <CapabilityCard
                            icon={Globe}
                            title="Live Local Weather"
                            description="Real-time Open-Meteo microclimate forecasts synced to your saved apiary coordinates."
                        />
                        <CapabilityCard
                            icon={Shield}
                            title="Bio-Security Guardrails"
                            description="Safety-first treatment rules and private row-level security for every beekeeper account."
                        />
                    </div>
                </div>
            </div>
            <style>{`
                .custom-scroll::-webkit-scrollbar { width: 4px; }
                .custom-scroll::-webkit-scrollbar-track { background: transparent; }
                .custom-scroll::-webkit-scrollbar-thumb { background: rgba(27, 145, 87, 0.25); border-radius: 10px; }
            `}</style>
        </motion.div>
    );
};

const Hexagon = ({ className }: { className?: string }) => (
    <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
    >
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    </svg>
);
