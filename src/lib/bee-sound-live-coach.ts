/**
 * Real-Time WebAudio Pre-Capture Acoustic Quality Coach.
 *
 * Streams live 24-band spectrum bars, SNR (dB), clipping %, 50/60 Hz mains hum
 * detection, and bee-band energy lock (140–600 Hz) while the beekeeper records,
 * preventing low-SNR or clipped field clips BEFORE classification runs.
 */

export type LiveQualityMetrics = {
  /** 24 normalized spectrum bars (0..100) spanning 100 Hz – 4000 Hz */
  bars: number[];
  /** Estimated live Signal-to-Noise Ratio in dB */
  snrDb: number;
  /** Fraction of samples hitting >= 0.98 peak (0..1) */
  clippingRatio: number;
  /** Share of band energy inside primary honeybee flight/buzz band (140–600 Hz) (0..1) */
  beeBandLock: number;
  /** True when 50/60 Hz mains electrical hum dominates low spectrum */
  mainsHumWarning: boolean;
  /** Ratio of sub-120 Hz wind rumble to 140–600 Hz bee buzz energy */
  windRatio: number;
  /** True when wind gusts (<120 Hz) are overwhelming the microphone */
  windWarning: boolean;
  /** Overall live capture readiness */
  status: "good" | "fair" | "poor";
  /** Real-time field coaching instruction for the beekeeper */
  coachTip: string;
};

export class LiveAcousticCoach {
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timerId: number | null = null;
  private noiseFloorPower = 1e-6;
  private frameCount = 0;

  start(stream: MediaStream, onMetrics: (m: LiveQualityMetrics) => void): void {
    this.stop();
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    this.audioCtx = new AudioCtx();
    this.source = this.audioCtx.createMediaStreamSource(stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.65;
    this.source.connect(this.analyser);

    const timeData = new Float32Array(this.analyser.fftSize);
    const freqDb = new Float32Array(this.analyser.frequencyBinCount);
    const sampleRate = this.audioCtx.sampleRate || 44100;
    const binHz = sampleRate / this.analyser.fftSize;

    this.noiseFloorPower = 1e-5;
    this.frameCount = 0;

    this.timerId = window.setInterval(() => {
      if (!this.analyser) return;
      this.analyser.getFloatTimeDomainData(timeData);
      this.analyser.getFloatFrequencyData(freqDb);
      this.frameCount += 1;

      // 1. RMS + Clipping ratio
      let sumSq = 0;
      let clipped = 0;
      for (let i = 0; i < timeData.length; i++) {
        const v = timeData[i];
        sumSq += v * v;
        if (Math.abs(v) >= 0.97) clipped += 1;
      }
      const rmsPow = sumSq / timeData.length;
      const clippingRatio = clipped / timeData.length;

      // Track rolling quiet floor for live SNR
      if (this.frameCount <= 3) {
        this.noiseFloorPower = Math.min(Math.max(rmsPow * 0.25, 1e-6), 1e-2);
      } else if (rmsPow < this.noiseFloorPower) {
        this.noiseFloorPower = 0.85 * this.noiseFloorPower + 0.15 * Math.max(rmsPow, 1e-7);
      } else {
        this.noiseFloorPower = 0.995 * this.noiseFloorPower + 0.005 * Math.max(rmsPow, 1e-7);
      }

      const snrDb = Math.max(
        0,
        Math.min(40, Math.round(10 * Math.log10(Math.max(rmsPow, 1e-7) / Math.max(this.noiseFloorPower, 1e-7)) * 10) / 10),
      );

      // 2. True linear-power band energies from dBFS FFT spectrum:
      //    bee buzz [140, 600) Hz vs [100, 4000] Hz total, 50/60 Hz hum [45, 68) Hz vs [75, 120) Hz floor, wind [20, 120) Hz
      let beeEnergy = 0;
      let totalEnergy = 0;
      let humEnergy = 0;
      let humBins = 0;
      let refLowEnergy = 0;
      let refLowBins = 0;
      let windEnergy = 0;
      for (let b = 1; b < freqDb.length; b++) {
        const hz = b * binHz;
        const db = Number.isFinite(freqDb[b]) ? Math.max(freqDb[b], -120) : -120;
        const p = Math.pow(10, db / 10);
        if (hz >= 45 && hz < 68) {
          humEnergy += p;
          humBins += 1;
        }
        if (hz >= 75 && hz < 120) {
          refLowEnergy += p;
          refLowBins += 1;
        }
        if (hz >= 20 && hz < 120) windEnergy += p;
        if (hz >= 100 && hz <= 4000) {
          totalEnergy += p;
          if (hz >= 140 && hz < 600) beeEnergy += p;
        }
      }
      const beeBandLock = Math.max(0, Math.min(1, beeEnergy / Math.max(totalEnergy, 1e-12)));
      const humMean = humBins > 0 ? humEnergy / humBins : 0;
      const refLowMean = refLowBins > 0 ? refLowEnergy / refLowBins : 1e-12;
      const mainsHumWarning = humMean > refLowMean * 10 && humEnergy > beeEnergy * 0.5 && humEnergy > 1e-7;
      const windRatio = Number(Math.min(99, windEnergy / Math.max(beeEnergy, 1e-12)).toFixed(2));
      const windWarning = windRatio > 1.35 && windEnergy > 1e-6 && !mainsHumWarning;

      // 3. 24-bar logarithmic spectrum from 100 Hz to 4000 Hz (dBFS mapped [-95, -20] -> [8, 100])
      const bars: number[] = [];
      const minF = 100;
      const maxF = 4000;
      for (let i = 0; i < 24; i++) {
        const f0 = minF * Math.pow(maxF / minF, i / 24);
        const f1 = minF * Math.pow(maxF / minF, (i + 1) / 24);
        const b0 = Math.max(1, Math.floor(f0 / binHz));
        const b1 = Math.min(freqDb.length - 1, Math.max(b0, Math.ceil(f1 / binHz)));
        let peakDb = -100;
        for (let b = b0; b <= b1; b++) {
          const val = Number.isFinite(freqDb[b]) ? freqDb[b] : -100;
          if (val > peakDb) peakDb = val;
        }
        const norm = Math.max(0, Math.min(1, (peakDb + 95) / 75));
        bars.push(Math.max(8, Math.round(norm * 100)));
      }

      // 4. Coaching guidance
      let status: LiveQualityMetrics["status"] = "good";
      let coachTip = "Strong hive acoustic lock — hold steady near the entrance.";
      if (clippingRatio > 0.03) {
        status = "poor";
        coachTip = "Audio clipping detected — pull phone back ~10 cm from the hive.";
      } else if (rmsPow < 5e-6) {
        status = "poor";
        coachTip = "Signal too quiet — move microphone ~10 cm from the entrance.";
      } else if (mainsHumWarning) {
        status = "poor";
        coachTip = "50/60 Hz electrical hum detected — step away from inverters or power lines.";
      } else if (windWarning) {
        status = "poor";
        coachTip = "Wind gust noise (<120 Hz) detected — cup hand around mic or stand on the downwind side.";
      } else if (beeBandLock < 0.28 || snrDb < 5.0) {
        status = "fair";
        coachTip = "Background noise detected — shield mic from wind and hold closer to brood/entrance.";
      }

      onMetrics({
        bars,
        snrDb,
        clippingRatio,
        beeBandLock,
        mainsHumWarning,
        windRatio,
        windWarning,
        status,
        coachTip,
      });
    }, 85);
  }

  stop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    try {
      this.source?.disconnect();
    } catch {}
    try {
      this.analyser?.disconnect();
    } catch {}
    try {
      void this.audioCtx?.close();
    } catch {}
    this.source = null;
    this.analyser = null;
    this.audioCtx = null;
  }
}
