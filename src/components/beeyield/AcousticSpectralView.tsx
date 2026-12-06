import React from 'react';
import SoundAnalysisView from './SoundAnalysisView';

interface AcousticSpectralViewProps {
    onTabChange?: (tab: string, message?: string, action?: string) => void;
    embedded?: boolean;
}

/**
 * AcousticSpectralView delegates directly to BeeYield's scientific Edge Sound Analysis v3
 * engine (live WebAudio FFT coach, STFT/Welch/YIN biomarkers, diurnal baseline drift,
 * Ceba AI multi-modal co-pilot, and verified ground-truth active learning).
 */
const AcousticSpectralView: React.FC<AcousticSpectralViewProps> = ({ onTabChange, embedded = true }) => {
    return <SoundAnalysisView onTabChange={onTabChange} embedded={embedded} />;
};

export default AcousticSpectralView;
