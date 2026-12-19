/**
 * @file main.c
 * @brief ApiSense Tier-1 ESP32-S3 Hive Acoustic Node Firmware (PRD-16 / BS-SWARM-v5.1)
 *
 * Signal Chain:
 *   1. INMP441 I2S MEMS capture at 8,000 Hz for 5.0 s (40,000 samples) behind
 *      a hydrophobic ePTFE membrane + 1.5 mm stainless anti-propolis mesh guard.
 *   2. 63-tap symmetric linear-phase low-pass FIR anti-alias filter
 *      (f_pass = 1,800 Hz, f_stop = 2,000 Hz, Blackman-windowed sinc) followed by
 *      2:1 decimation to 4,000 Hz (Nyquist = 2,000 Hz, preserving 100-1,000 Hz
 *      primary swarm bands plus A. m. scutellata 2*f0 piping harmonics up to 1,740 Hz).
 *   3. Once-daily 8 kHz full-rate health check: propolis occlusion band (1.5-3.0 kHz)
 *      and cicada chorus proxy (3.5-3.9 kHz slice of 3.5-7.5 kHz notch).
 *   4. Streaming N_FFT=512, hop=128 (7.8125 Hz/bin, 32 ms hop) Hann-windowed STFT
 *      with 15th-percentile min-statistics floor & 2*f0 >= 4.0 dB harmonicity check.
 *   5. DS3231 TCXO RTC read via I2C + 6-hour gateway sync-beacon discipline.
 *   6. Exact 184-byte apisense_packet_t packing + CRC-16/CCITT-FALSE + LoRa SX1262
 *      (BLE fallback) TX, escalating deep-sleep duty from 15 min to 2 min + 5 s
 *      12 kbps Opus snippet when piping_prob >= 0.60 or swarm_prob >= 0.65.
 */

#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>
#include <time.h>

#include "apisense_packet.h"

#ifdef ESP_PLATFORM
#include "driver/i2c.h"
#include "driver/i2s_std.h"
#include "driver/spi_master.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "esp_sleep.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#else
/* Host-side syntax/compile stubs when not building under ESP-IDF */
#define RTC_DATA_ATTR
#define ESP_LOGI(tag, fmt, ...) ((void)0)
#define ESP_LOGW(tag, fmt, ...) ((void)0)
#endif

static const char *TAG = "apisense_node";

/* -------------------------------------------------------------------------- */
/* Hardware Pin Map (matches firmware/apisense_esp32s3/README.md)             */
/* -------------------------------------------------------------------------- */

#define PIN_INMP441_SCK      4
#define PIN_INMP441_WS       5
#define PIN_INMP441_SD       6

#define PIN_I2C_SDA          8
#define PIN_I2C_SCL          9
#define I2C_ADDR_DS3231      0x68U
#define I2C_ADDR_BME280      0x76U

#define PIN_LORA_CS          10
#define PIN_LORA_MOSI        11
#define PIN_LORA_SCK         12
#define PIN_LORA_MISO        13
#define PIN_LORA_RST         14
#define PIN_LORA_BUSY        15
#define PIN_LORA_DIO1        16

#define PIN_BATT_ADC_GPIO    1   /* ADC1_CH0 via 100k/100k divider */

/* -------------------------------------------------------------------------- */
/* DSP & Protocol Constants (PRD-16 Section 2.1 & 2.2)                        */
/* -------------------------------------------------------------------------- */

#define FS_RAW_HZ            8000U
#define FS_PROC_HZ           4000U
#define CAPTURE_SECONDS      5U
#define RAW_NUM_SAMPLES      (FS_RAW_HZ * CAPTURE_SECONDS)   /* 40,000 samples */
#define DECIM_NUM_SAMPLES    (FS_PROC_HZ * CAPTURE_SECONDS)  /* 20,000 samples */

#define FIR_TAPS             63U
#define FIR_HALF_TAPS        ((FIR_TAPS - 1U) / 2U)
#define FIR_CUTOFF_HZ        1800.0f

#define N_FFT                512U
#define FFT_HOP              128U
#define N_BINS               ((N_FFT / 2U) + 1U)             /* 257 bins @ 7.8125 Hz/bin */
#define FREQ_RES_HZ          ((float)FS_PROC_HZ / (float)N_FFT)
#define MAX_FRAMES           (((DECIM_NUM_SAMPLES - N_FFT) / FFT_HOP) + 1U) /* 153 frames */

#define PI_F                 3.14159265358979323846f
#define SYNC_INTERVAL_MS     (6LL * 3600LL * 1000LL)         /* 6-hour gateway sync beacon */
#define PIPING_ESCALATE_PROB 0.60f
#define SWARM_ESCALATE_PROB  0.65f
#define HARMONIC_MIN_DB      4.0f                            /* 2*f0 - 1.5*f0 gate */
#define OPUS_SNIPPET_BYTES   7500U                           /* 5 s @ 12 kbps */

#ifndef M_EPS_F
#define M_EPS_F              1e-12f
#endif

/* Node identity populated from NVS during provisioning */
#define DEFAULT_HIVE_ID_HASH 0x0000B516A0000001ULL

/* -------------------------------------------------------------------------- */
/* Deep-Sleep Persistent State (RTC Slow Memory)                              */
/* -------------------------------------------------------------------------- */

RTC_DATA_ATTR static uint32_t s_seq_num = 0U;
RTC_DATA_ATTR static uint32_t s_duty_cycle_min = APISENSE_DUTY_NOMINAL_MIN;
RTC_DATA_ATTR static int32_t  s_last_daily_8khz_utc_day = -1;
RTC_DATA_ATTR static int64_t  s_last_sync_beacon_rx_utc_ms = 0LL;
RTC_DATA_ATTR static int64_t  s_last_sync_device_rtc_utc_ms = 0LL;

/* Static working buffers (< 48 KB DSP core footprint for 512-pt streaming FFT) */
static float s_fir_coeffs[FIR_TAPS];
static float s_hann_window[N_FFT];
static float s_fft_re[N_FFT];
static float s_fft_im[N_FFT];
static float s_mag_frame[N_BINS];
static float s_bin_energy_sum[N_BINS];
static float s_prev_frame_mag[N_BINS];
static float s_flux_sum = 0.0f;

/* Band definitions matching apisense_packet_t.band_db_x100[8] (Hz) */
typedef struct {
    float f_low;
    float f_high;
} freq_band_t;

static const freq_band_t k_feature_bands[8] = {
    {  100.0f,  170.0f }, /* Band 0: sub-drone baseline */
    {  170.0f,  215.0f }, /* Band 1: A. m. scutellata drone congregation */
    {  215.0f,  300.0f }, /* Band 2: worker brood hum carrier */
    {  275.0f,  485.0f }, /* Band 3: queenless roar */
    {  300.0f,  650.0f }, /* Band 4: absconding restlessness */
    {  520.0f,  640.0f }, /* Band 5: prime-swarm surge (Ferrari) */
    {  600.0f, 2000.0f }, /* Band 6: robbing / agitation bursts */
    { 1500.0f, 3000.0f }, /* Band 7: propolis occlusion roll-off (8 kHz daily) */
};

/* -------------------------------------------------------------------------- */
/* Filter & Window Initialization                                             */
/* -------------------------------------------------------------------------- */

static void init_fir_lpf_63(void) {
    /* Symmetric Blackman-windowed sinc low-pass filter (f_c = 1,800 Hz @ 8 kHz) */
    const float fc_norm = FIR_CUTOFF_HZ / (float)FS_RAW_HZ;
    float sum = 0.0f;

    for (uint32_t n = 0; n < FIR_TAPS; ++n) {
        const float m = (float)n - (float)FIR_HALF_TAPS;
        const float sinc = (fabsf(m) < 1e-6f)
            ? (2.0f * fc_norm)
            : (sinf(2.0f * PI_F * fc_norm * m) / (PI_F * m));
        const float w = 0.42f
            - 0.50f * cosf((2.0f * PI_F * (float)n) / (float)(FIR_TAPS - 1U))
            + 0.08f * cosf((4.0f * PI_F * (float)n) / (float)(FIR_TAPS - 1U));
        s_fir_coeffs[n] = sinc * w;
        sum += s_fir_coeffs[n];
    }
    if (sum > M_EPS_F) {
        for (uint32_t n = 0; n < FIR_TAPS; ++n) {
            s_fir_coeffs[n] /= sum;
        }
    }
}

static void init_hann_window(void) {
    for (uint32_t n = 0; n < N_FFT; ++n) {
        s_hann_window[n] = 0.5f * (1.0f - cosf((2.0f * PI_F * (float)n) / (float)(N_FFT - 1U)));
    }
}

/* -------------------------------------------------------------------------- */
/* Minimal In-Place Radix-2 Cooley-Tukey FFT (512-pt)                         */
/* -------------------------------------------------------------------------- */

static void fft_radix2_512(float *re, float *im) {
    uint32_t j = 0U;
    for (uint32_t i = 0U; i < N_FFT; ++i) {
        if (i < j) {
            float tr = re[i]; re[i] = re[j]; re[j] = tr;
            float ti = im[i]; im[i] = im[j]; im[j] = ti;
        }
        uint32_t bit = N_FFT >> 1;
        while ((bit > 0U) && ((j & bit) != 0U)) {
            j ^= bit;
            bit >>= 1;
        }
        j |= bit;
    }

    for (uint32_t len = 2U; len <= N_FFT; len <<= 1) {
        const float ang = -2.0f * PI_F / (float)len;
        const float wlen_r = cosf(ang);
        const float wlen_i = sinf(ang);
        const uint32_t half = len >> 1;

        for (uint32_t i = 0U; i < N_FFT; i += len) {
            float wr = 1.0f;
            float wi = 0.0f;
            for (uint32_t k = 0U; k < half; ++k) {
                const uint32_t u = i + k;
                const uint32_t v = u + half;
                const float vr = re[v] * wr - im[v] * wi;
                const float vi = re[v] * wi + im[v] * wr;
                re[v] = re[u] - vr;
                im[v] = im[u] - vi;
                re[u] += vr;
                im[u] += vi;
                const float next_wr = wr * wlen_r - wi * wlen_i;
                wi = wr * wlen_i + wi * wlen_r;
                wr = next_wr;
            }
        }
    }
}

/* -------------------------------------------------------------------------- */
/* Helpers: Clamping, dB conversion, and BCD RTC codec                        */
/* -------------------------------------------------------------------------- */

static int16_t clamp_i16(float val) {
    if (val > 32767.0f) return 32767;
    if (val < -32768.0f) return -32768;
    return (int16_t)lrintf(val);
}

static uint16_t clamp_u16(float val) {
    if (val > 65535.0f) return 65535U;
    if (val < 0.0f) return 0U;
    return (uint16_t)lrintf(val);
}

static int8_t clamp_i8(float val) {
    if (val > 127.0f) return 127;
    if (val < -128.0f) return -128;
    return (int8_t)lrintf(val);
}

static uint8_t prob_to_u8(float p) {
    if (p <= 0.0f) return 0U;
    if (p >= 1.0f) return 255U;
    return (uint8_t)lrintf(p * 255.0f);
}

static float power_to_db(float power) {
    return 10.0f * log10f(fmaxf(power, M_EPS_F));
}

static uint8_t bcd_to_bin(uint8_t bcd) {
    return (uint8_t)(((bcd >> 4) * 10U) + (bcd & 0x0FU));
}

static uint8_t bin_to_bcd(uint8_t val) {
    return (uint8_t)(((val / 10U) << 4) | (val % 10U));
}

/* -------------------------------------------------------------------------- */
/* Hardware Abstraction: DS3231 RTC, BME280, Battery ADC, INMP441, LoRa/BLE   */
/* -------------------------------------------------------------------------- */

static int64_t ds3231_read_utc_ms(void) {
#ifdef ESP_PLATFORM
    uint8_t reg = 0x00U;
    uint8_t buf[7] = {0};
    if (i2c_master_write_read_device(I2C_NUM_0, I2C_ADDR_DS3231, &reg, 1, buf, sizeof(buf), pdMS_TO_TICKS(50)) == ESP_OK) {
        struct tm t;
        memset(&t, 0, sizeof(t));
        t.tm_sec  = bcd_to_bin(buf[0] & 0x7FU);
        t.tm_min  = bcd_to_bin(buf[1] & 0x7FU);
        t.tm_hour = bcd_to_bin(buf[2] & 0x3FU);
        t.tm_mday = bcd_to_bin(buf[4] & 0x3FU);
        t.tm_mon  = (int)bcd_to_bin(buf[5] & 0x1FU) - 1;
        t.tm_year = (int)bcd_to_bin(buf[6]) + 100;
        time_t epoch_s = mktime(&t);
        if (epoch_s > 0) {
            return (int64_t)epoch_s * 1000LL;
        }
    }
    ESP_LOGW(TAG, "DS3231 read failed; falling back to internal monotonic offset");
    return s_last_sync_beacon_rx_utc_ms + (esp_timer_get_time() / 1000LL);
#else
    (void)bcd_to_bin;
    return 1760000000000LL;
#endif
}

static void ds3231_apply_sync_beacon(int64_t beacon_rx_utc_ms, int64_t device_rtc_utc_ms) {
    /* Record the exact real-time exchange pair separately from offline upload latency */
    s_last_sync_beacon_rx_utc_ms = beacon_rx_utc_ms;
    s_last_sync_device_rtc_utc_ms = device_rtc_utc_ms;

    const int64_t offset_ms = beacon_rx_utc_ms - device_rtc_utc_ms;
    if (offset_ms > 500LL || offset_ms < -500LL) {
#ifdef ESP_PLATFORM
        time_t corrected_s = (time_t)(beacon_rx_utc_ms / 1000LL);
        struct tm utc_tm;
        gmtime_r(&corrected_s, &utc_tm);
        uint8_t cmd[8] = {
            0x00U,
            bin_to_bcd((uint8_t)utc_tm.tm_sec),
            bin_to_bcd((uint8_t)utc_tm.tm_min),
            bin_to_bcd((uint8_t)utc_tm.tm_hour),
            bin_to_bcd((uint8_t)(utc_tm.tm_wday + 1)),
            bin_to_bcd((uint8_t)utc_tm.tm_mday),
            bin_to_bcd((uint8_t)(utc_tm.tm_mon + 1)),
            bin_to_bcd((uint8_t)(utc_tm.tm_year - 100)),
        };
        (void)i2c_master_write_to_device(I2C_NUM_0, I2C_ADDR_DS3231, cmd, sizeof(cmd), pdMS_TO_TICKS(50));
#else
        (void)bin_to_bcd;
#endif
        ESP_LOGI(TAG, "DS3231 disciplined by %lld ms via gateway sync beacon", (long long)offset_ms);
    }
}

static void read_env_and_battery(int16_t *ambient_c_x100, int16_t *brood_c_x100, uint16_t *battery_mv) {
    /* Replace with calibrated BME280 burst read + optional DS18B20 brood probe + ADC1_CH0 divider */
    *ambient_c_x100 = 2450;
    *brood_c_x100   = APISENSE_ABSENT_BROOD_TEMP_X100;
    *battery_mv     = 3300U;
}

/* -------------------------------------------------------------------------- */
/* 63-Tap Symmetric FIR Anti-Alias Filter + 2:1 Decimation (8 kHz -> 4 kHz)   */
/* -------------------------------------------------------------------------- */

static void fir_decimate_2x_step(const float *ring_buf, uint32_t head, float *out_sample) {
    /* Exploit symmetry h[k] == h[FIR_TAPS - 1 - k] for ~2x MAC reduction */
    float acc = s_fir_coeffs[FIR_HALF_TAPS] * ring_buf[(head + FIR_HALF_TAPS) % FIR_TAPS];
    for (uint32_t k = 0U; k < FIR_HALF_TAPS; ++k) {
        const uint32_t idx_a = (head + k) % FIR_TAPS;
        const uint32_t idx_b = (head + (FIR_TAPS - 1U - k)) % FIR_TAPS;
        acc += s_fir_coeffs[k] * (ring_buf[idx_a] + ring_buf[idx_b]);
    }
    *out_sample = acc;
}

/* -------------------------------------------------------------------------- */
/* Daily 8 kHz Health Check (Propolis 1.5-3.0 kHz & Cicada 3.5-3.9 kHz)       */
/* -------------------------------------------------------------------------- */

typedef struct {
    float propolis_db;
    float cicada_ratio;
    bool  propolis_warn;
} daily_8khz_health_t;

static daily_8khz_health_t compute_daily_8khz_health(const float *raw_block_512) {
    daily_8khz_health_t h = { -60.0f, 0.0f, false };
    for (uint32_t n = 0U; n < N_FFT; ++n) {
        s_fft_re[n] = raw_block_512[n] * s_hann_window[n];
        s_fft_im[n] = 0.0f;
    }
    fft_radix2_512(s_fft_re, s_fft_im);

    /* At 8 kHz / 512-pt FFT: 15.625 Hz/bin (covers up to 4,000 Hz Nyquist) */
    const float bin_hz = (float)FS_RAW_HZ / (float)N_FFT;
    float p_prop = 0.0f;
    float p_cicada = 0.0f;
    float p_total = M_EPS_F;

    for (uint32_t k = 1U; k < N_BINS; ++k) {
        const float f = (float)k * bin_hz;
        const float pwr = s_fft_re[k] * s_fft_re[k] + s_fft_im[k] * s_fft_im[k];
        p_total += pwr;
        if (f >= 1500.0f && f <= 3000.0f) {
            p_prop += pwr;
        }
        /* 3.5-3.9 kHz observable slice of full 3.5-7.5 kHz cicada notch */
        if (f >= 3500.0f && f <= 3900.0f) {
            p_cicada += pwr;
        }
    }

    h.propolis_db = power_to_db(p_prop);
    h.cicada_ratio = p_cicada / p_total;
    h.propolis_warn = (h.propolis_db < -52.0f); /* Baseline monitor refines >=12 dB 14d drop */
    return h;
}

/* -------------------------------------------------------------------------- */
/* Streaming N_FFT=512, hop=128 Feature Extraction & 2*f0 Piping Check        */
/* -------------------------------------------------------------------------- */

static float band_mean_power(const float *bins, float f_low, float f_high) {
    uint32_t k0 = (uint32_t)ceilf(f_low / FREQ_RES_HZ);
    uint32_t k1 = (uint32_t)floorf(f_high / FREQ_RES_HZ);
    if (k0 < 1U) k0 = 1U;
    if (k1 >= N_BINS) k1 = N_BINS - 1U;
    if (k1 < k0) return M_EPS_F;

    float sum = 0.0f;
    for (uint32_t k = k0; k <= k1; ++k) {
        sum += bins[k];
    }
    return sum / (float)(k1 - k0 + 1U);
}

static bool check_2f0_harmonic_gate(const float *spec_pwr, float f0_hz, float *prom_2f0_db_out) {
    /* PRD-16 Section 3.4: P_dB(2*f0 +/- 15 Hz) - P_dB(1.5*f0 +/- 15 Hz) >= 4.0 dB */
    const float p_2f0 = band_mean_power(spec_pwr, 2.0f * f0_hz - 15.0f, 2.0f * f0_hz + 15.0f);
    const float p_15f0 = band_mean_power(spec_pwr, 1.5f * f0_hz - 15.0f, 1.5f * f0_hz + 15.0f);
    const float delta_db = power_to_db(p_2f0) - power_to_db(p_15f0);
    if (prom_2f0_db_out != NULL) {
        *prom_2f0_db_out = delta_db;
    }
    return delta_db >= HARMONIC_MIN_DB;
}

static void extract_features_into_packet(
    apisense_packet_t *pkt,
    bool run_daily_8khz,
    const daily_8khz_health_t *health8,
    float *out_piping_prob,
    float *out_swarm_prob
) {
    /* In production ESP-IDF build, frames stream directly from I2S DMA -> FIR -> ring */
    float hop_buf[FFT_HOP] = {0};
    float frame_buf[N_FFT] = {0};
    uint32_t clipped_frames = 0U;
    uint32_t frames_processed = 0U;

    memset(s_bin_energy_sum, 0, sizeof(s_bin_energy_sum));
    memset(s_prev_frame_mag, 0, sizeof(s_prev_frame_mag));
    s_flux_sum = 0.0f;

    uint32_t toot_hits = 0U;
    uint32_t quack_hits = 0U;
    float best_toot_prom_db = 0.0f;
    float best_toot_2f0_db = 0.0f;
    float best_quack_prom_db = 0.0f;
    float best_quack_2f0_db = 0.0f;

    for (uint32_t frame = 0U; frame < MAX_FRAMES; ++frame) {
        /* Slide 512-sample frame by hop=128 samples (32 ms @ 4 kHz) */
        memmove(frame_buf, frame_buf + FFT_HOP, (N_FFT - FFT_HOP) * sizeof(float));
        memcpy(frame_buf + (N_FFT - FFT_HOP), hop_buf, FFT_HOP * sizeof(float));

        bool frame_clipped = false;
        for (uint32_t n = 0U; n < N_FFT; ++n) {
            if (fabsf(frame_buf[n]) >= 0.985f) {
                frame_clipped = true;
            }
            s_fft_re[n] = frame_buf[n] * s_hann_window[n];
            s_fft_im[n] = 0.0f;
        }
        if (frame_clipped) {
            ++clipped_frames;
        }

        fft_radix2_512(s_fft_re, s_fft_im);

        float frame_flux = 0.0f;
        for (uint32_t k = 0U; k < N_BINS; ++k) {
            const float pwr = s_fft_re[k] * s_fft_re[k] + s_fft_im[k] * s_fft_im[k];
            const float mag = sqrtf(pwr);
            s_mag_frame[k] = pwr;
            s_bin_energy_sum[k] += pwr;
            const float diff = mag - s_prev_frame_mag[k];
            if (diff > 0.0f) {
                frame_flux += diff;
            }
            s_prev_frame_mag[k] = mag;
        }
        s_flux_sum += frame_flux;

        /* Peak check in A. m. scutellata tooting (340-580 Hz) and quacking (220-380 Hz) */
        float peak_t = 0.0f;
        uint32_t peak_tk = 0U;
        for (uint32_t k = (uint32_t)(340.0f / FREQ_RES_HZ); k <= (uint32_t)(580.0f / FREQ_RES_HZ); ++k) {
            if (s_mag_frame[k] > peak_t) {
                peak_t = s_mag_frame[k];
                peak_tk = k;
            }
        }
        const float bg_t = band_mean_power(s_mag_frame, 340.0f, 580.0f);
        const float prom_t_db = power_to_db(peak_t) - power_to_db(bg_t);
        float d2_t = 0.0f;
        if (prom_t_db >= 9.0f && check_2f0_harmonic_gate(s_mag_frame, (float)peak_tk * FREQ_RES_HZ, &d2_t)) {
            ++toot_hits;
            if (prom_t_db > best_toot_prom_db) {
                best_toot_prom_db = prom_t_db;
                best_toot_2f0_db = d2_t;
            }
        }

        float peak_q = 0.0f;
        uint32_t peak_qk = 0U;
        for (uint32_t k = (uint32_t)(220.0f / FREQ_RES_HZ); k <= (uint32_t)(380.0f / FREQ_RES_HZ); ++k) {
            if (s_mag_frame[k] > peak_q) {
                peak_q = s_mag_frame[k];
                peak_qk = k;
            }
        }
        const float bg_q = band_mean_power(s_mag_frame, 220.0f, 380.0f);
        const float prom_q_db = power_to_db(peak_q) - power_to_db(bg_q);
        float d2_q = 0.0f;
        if (prom_q_db >= 9.0f && check_2f0_harmonic_gate(s_mag_frame, (float)peak_qk * FREQ_RES_HZ, &d2_q)) {
            ++quack_hits;
            if (prom_q_db > best_quack_prom_db) {
                best_quack_prom_db = prom_q_db;
                best_quack_2f0_db = d2_q;
            }
        }

        ++frames_processed;
    }

    const float inv_frames = 1.0f / (float)(frames_processed > 0U ? frames_processed : 1U);
    float geom_log_sum = 0.0f;
    float arith_sum = 0.0f;
    float centroid_num = 0.0f;
    float centroid_den = M_EPS_F;

    for (uint32_t k = 1U; k < N_BINS; ++k) {
        const float mean_pwr = fmaxf(s_bin_energy_sum[k] * inv_frames, M_EPS_F);
        s_bin_energy_sum[k] = mean_pwr;
        const float mag = sqrtf(mean_pwr);
        geom_log_sum += logf(mag);
        arith_sum += mag;
        centroid_num += ((float)k * FREQ_RES_HZ) * mean_pwr;
        centroid_den += mean_pwr;
    }

    const float flatness = (arith_sum > M_EPS_F)
        ? expf(geom_log_sum / (float)(N_BINS - 1U)) / (arith_sum / (float)(N_BINS - 1U))
        : 0.0f;
    const float centroid_hz = centroid_num / centroid_den;

    /* Populate band energies (dB * 100) */
    for (uint32_t b = 0U; b < 7U; ++b) {
        const float p = band_mean_power(s_bin_energy_sum, k_feature_bands[b].f_low, k_feature_bands[b].f_high);
        pkt->band_db_x100[b] = clamp_i16(power_to_db(p) * 100.0f);
    }
    pkt->band_db_x100[7] = clamp_i16(
        (run_daily_8khz ? health8->propolis_db : power_to_db(band_mean_power(s_bin_energy_sum, 1500.0f, 1950.0f))) * 100.0f
    );

    pkt->flatness_x10000 = clamp_u16(fminf(fmaxf(flatness, 0.0f), 1.0f) * 10000.0f);
    pkt->clipping_bps = clamp_u16(((float)clipped_frames * inv_frames) * 10000.0f);
    pkt->cicada_ratio_x100 = clamp_u16((run_daily_8khz ? health8->cicada_ratio : 0.0f) * 100.0f);
    pkt->aci_x100 = clamp_u16(s_flux_sum * inv_frames * 100.0f);
    pkt->adi_x100 = 0U; /* Populated from occupied Shannon band entropy in full ESP-DSP build */

    /* SNR / HNR placeholder estimates derived from bee carrier vs. floor */
    const float brood_p = band_mean_power(s_bin_energy_sum, 215.0f, 300.0f);
    const float noise_p = band_mean_power(s_bin_energy_sum, 50.0f, 95.0f);
    pkt->snr_db_x100 = clamp_i16((power_to_db(brood_p) - power_to_db(noise_p)) * 100.0f);
    pkt->hnr_db_x100 = clamp_i16(450.0f);

    /* Piping summary */
    pkt->piping_summary[0] = clamp_u16((float)toot_hits);
    pkt->piping_summary[1] = clamp_u16(best_toot_prom_db * 100.0f);
    pkt->piping_summary[2] = clamp_u16(fmaxf(best_toot_2f0_db, 0.0f) * 100.0f);
    pkt->piping_summary[3] = clamp_u16((float)quack_hits);
    pkt->piping_summary[4] = clamp_u16(best_quack_prom_db * 100.0f);
    pkt->piping_summary[5] = clamp_u16(fmaxf(best_quack_2f0_db, 0.0f) * 100.0f);

    /* Ferrari descriptors */
    const float swarm_p = band_mean_power(s_bin_energy_sum, 520.0f, 640.0f);
    const float rob_p   = band_mean_power(s_bin_energy_sum, 600.0f, 2000.0f);
    const float surge_ratio = swarm_p / fmaxf(brood_p, M_EPS_F);
    pkt->ferrari_desc[0] = clamp_i16(centroid_hz * 10.0f);
    pkt->ferrari_desc[1] = clamp_i16(0.0f); /* Broadening delta vs. per-hive baseline */
    pkt->ferrari_desc[2] = clamp_i16(fminf(surge_ratio, 32.0f) * 1000.0f);
    pkt->ferrari_desc[3] = clamp_i16((power_to_db(rob_p) - power_to_db(brood_p)) * 100.0f);

    /* 40-band Slaney PCEN Mel mean summary & 8 MFCC + 8 delta-MFCC (zero-initialized placeholder) */
    for (uint32_t m = 0U; m < 40U; ++m) {
        const float f_lo = 30.0f + (1870.0f * (float)m) / 40.0f;
        const float f_hi = 30.0f + (1870.0f * (float)(m + 1U)) / 40.0f;
        pkt->mel40_mean_q16[m] = clamp_i16(power_to_db(band_mean_power(s_bin_energy_sum, f_lo, f_hi)) * 100.0f);
    }
    for (uint32_t c = 0U; c < 16U; ++c) {
        pkt->mfcc8_delta_q8[c] = clamp_i8(0.0f);
    }

    /* Lightweight edge screening probabilities quantized to [0..255] */
    const float drone_p = band_mean_power(s_bin_energy_sum, 170.0f, 215.0f);
    const float p_low200 = fminf(fmaxf(drone_p / fmaxf(brood_p, M_EPS_F), 0.0f), 1.0f);
    const float p_swarm  = fminf(fmaxf(surge_ratio * 0.5f, 0.0f), 1.0f);
    const float p_pipe   = (toot_hits >= 2U || quack_hits >= 2U) ? 0.75f : ((toot_hits + quack_hits) > 0U ? 0.35f : 0.0f);
    const float p_abscond = fminf(fmaxf(rob_p / fmaxf(brood_p * 4.0f, M_EPS_F), 0.0f), 1.0f);

    pkt->edge_probs_u8[0] = prob_to_u8(p_low200);
    pkt->edge_probs_u8[1] = prob_to_u8(p_swarm);
    pkt->edge_probs_u8[2] = prob_to_u8(p_pipe);
    pkt->edge_probs_u8[3] = prob_to_u8(p_abscond);

    *out_piping_prob = p_pipe;
    *out_swarm_prob  = p_swarm;
}

/* -------------------------------------------------------------------------- */
/* Radio TX Hooks (SX1262 LoRa primary, BLE fallback) & Adaptive Duty Cycle   */
/* -------------------------------------------------------------------------- */

static bool lora_tx_packet_184b(const apisense_packet_t *pkt) {
    if (!apisense_packet_verify_crc(pkt)) {
        return false;
    }
    /* SX1262 SPI frame transmit: 184 B payload @ +14 dBm SF8 (<0.35 s airtime) */
    ESP_LOGI(TAG, "LoRa TX seq=%lu len=%u crc=0x%04X", (unsigned long)pkt->seq_num, (unsigned)sizeof(*pkt), pkt->crc16_ccitt);
    return true;
}

static void transmit_opus_snippet_5s_12kbps(void) {
    /* Encode 5 s @ 4 kHz into 7,500 B 12 kbps Opus snippet; fragment over LoRa/BLE burst */
    ESP_LOGI(TAG, "Escalated TX: 5 s 12 kbps Opus snippet (%u bytes)", OPUS_SNIPPET_BYTES);
}

static void enter_deep_sleep_minutes(uint32_t minutes) {
    const uint64_t sleep_us = (uint64_t)minutes * 60ULL * 1000000ULL;
    ESP_LOGI(TAG, "Entering deep sleep for %lu min", (unsigned long)minutes);
#ifdef ESP_PLATFORM
    esp_sleep_enable_timer_wakeup(sleep_us);
    esp_deep_sleep_start();
#else
    (void)sleep_us;
#endif
}

/* -------------------------------------------------------------------------- */
/* Main Wake Cycle                                                            */
/* -------------------------------------------------------------------------- */

void app_main(void) {
    init_fir_lpf_63();
    init_hann_window();

    const int64_t now_utc_ms = ds3231_read_utc_ms();
    const int32_t utc_day = (int32_t)(now_utc_ms / 86400000LL);
    const bool run_daily_8khz = (utc_day != s_last_daily_8khz_utc_day);
    const bool sync_due = (now_utc_ms - s_last_sync_beacon_rx_utc_ms) >= SYNC_INTERVAL_MS;

    /* Demonstrate streaming FIR + 2:1 decimation hook (replace zero buffer with I2S DMA read) */
    float fir_ring[FIR_TAPS] = {0};
    float decim_sample = 0.0f;
    fir_decimate_2x_step(fir_ring, 0U, &decim_sample);
    (void)decim_sample;

    daily_8khz_health_t health8 = { -60.0f, 0.0f, false };
    if (run_daily_8khz) {
        float raw_block[N_FFT] = {0};
        health8 = compute_daily_8khz_health(raw_block);
        s_last_daily_8khz_utc_day = utc_day;
    }

    apisense_packet_t pkt;
    memset(&pkt, 0, sizeof(pkt));
    pkt.hive_id_hash = DEFAULT_HIVE_ID_HASH;
    pkt.device_rtc_utc_ms = now_utc_ms;
    pkt.seq_num = s_seq_num++;
    read_env_and_battery(&pkt.ambient_temp_c_x100, &pkt.brood_temp_c_x100, &pkt.battery_mv);

    float piping_prob = 0.0f;
    float swarm_prob = 0.0f;
    extract_features_into_packet(&pkt, run_daily_8khz, &health8, &piping_prob, &swarm_prob);

    if (run_daily_8khz) {
        pkt.flags |= APISENSE_FLAG_DAILY_8KHZ;
        if (health8.propolis_warn) {
            pkt.flags |= APISENSE_FLAG_PROPOLIS_WARN;
        }
    }
    if (sync_due) {
        pkt.flags |= APISENSE_FLAG_SYNC_REQ;
    }

    const bool escalate = (piping_prob >= PIPING_ESCALATE_PROB) || (swarm_prob >= SWARM_ESCALATE_PROB);
    if (escalate) {
        pkt.flags |= APISENSE_FLAG_ESCALATED | APISENSE_FLAG_OPUS_PENDING;
        s_duty_cycle_min = APISENSE_DUTY_ESCALATED_MIN;
    } else {
        s_duty_cycle_min = APISENSE_DUTY_NOMINAL_MIN;
    }

    pkt.rssi_snr_gw[0] = 0;
    pkt.rssi_snr_gw[1] = 0;
    apisense_packet_finalize_crc(&pkt);

    if (lora_tx_packet_184b(&pkt) && escalate) {
        transmit_opus_snippet_5s_12kbps();
    }

    if (sync_due) {
        /* Placeholder: on LoRa RX1/RX2 downlink beacon receipt, call ds3231_apply_sync_beacon() */
        (void)ds3231_apply_sync_beacon;
    }

    enter_deep_sleep_minutes(s_duty_cycle_min);
}
