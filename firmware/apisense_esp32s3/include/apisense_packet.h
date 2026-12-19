/**
 * @file apisense_packet.h
 * @brief Exact 184-byte little-endian wire contract for PRD-16 / BS-SWARM-v5.1.
 *
 * Byte-for-byte parity with Python `multi_horizon.EDGE_PACKET_FMT`:
 *   "<HQqIHhhHhHhHHHH8h6H4h40h16b4B2bH" (182-byte body + 2-byte CRC-16/CCITT-FALSE)
 */

#ifndef APISENSE_PACKET_H
#define APISENSE_PACKET_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define APISENSE_PACKET_MAGIC         0xB516U
#define APISENSE_PACKET_BODY_SIZE     182U
#define APISENSE_PACKET_SIZE          184U

#define APISENSE_CRC16_POLY           0x1021U
#define APISENSE_CRC16_INIT           0xFFFFU

#define APISENSE_ABSENT_BROOD_TEMP_X100 (-32768)
#define APISENSE_DUTY_NOMINAL_MIN       15U
#define APISENSE_DUTY_ESCALATED_MIN     2U

/* Telemetry flag bitmasks matching multi_horizon.py (PRD-16 Section 2.2) */
#define APISENSE_FLAG_ESCALATED       (1U << 0)
#define APISENSE_FLAG_DAILY_8KHZ      (1U << 1)
#define APISENSE_FLAG_PROPOLIS_WARN   (1U << 2)
#define APISENSE_FLAG_OPUS_PENDING    (1U << 3)
#define APISENSE_FLAG_SYNC_REQ        (1U << 4)

/* Exact packed little-endian wire struct (ESP32-S3 Xtensa LX7 is little-endian) */
typedef struct __attribute__((packed)) {
    uint16_t magic_ver;             /*   0..1   (H)   0xB516 schema identifier */
    uint64_t hive_id_hash;          /*   2..9   (Q)   truncated SHA-256 of canonical hive UUID */
    int64_t  device_rtc_utc_ms;     /*  10..17  (q)   DS3231 TCXO UTC epoch milliseconds */
    uint32_t seq_num;               /*  18..21  (I)   monotonic wake counter */
    uint16_t flags;                 /*  22..23  (H)   APISENSE_FLAG_* bitfield + VAD bits */
    int16_t  ambient_temp_c_x100;   /*  24..25  (h)   BME280 ambient deg C * 100 */
    int16_t  brood_temp_c_x100;     /*  26..27  (h)   ApiSense probe deg C * 100 (-32768 absent) */
    uint16_t battery_mv;            /*  28..29  (H)   LiFePO4 rail millivolts */
    int16_t  snr_db_x100;           /*  30..31  (h)   quality gate SNR (dB * 100) */
    uint16_t flatness_x10000;       /*  32..33  (H)   Wiener spectral flatness [0..10000] */
    int16_t  hnr_db_x100;           /*  34..35  (h)   autocorrelation HNR (dB * 100) */
    uint16_t clipping_bps;          /*  36..37  (H)   clipped frames basis points [0..10000] */
    uint16_t cicada_ratio_x100;     /*  38..39  (H)   3.5-3.9 kHz proxy ratio (daily 8 kHz) */
    uint16_t aci_x100;              /*  40..41  (H)   Acoustic Complexity Index * 100 */
    uint16_t adi_x100;              /*  42..43  (H)   Acoustic Diversity Index * 100 */
    int16_t  band_db_x100[8];       /*  44..59  (8h)  100-170,170-215,215-300,275-485,300-650,520-640,600-2000,1500-3000 Hz */
    uint16_t piping_summary[6];     /*  60..71  (6H)  toot_cnt,toot_prom,toot_2f0,quack_cnt,quack_prom,quack_2f0 */
    int16_t  ferrari_desc[4];       /*  72..79  (4h)  centroid_x10,broadening_db_x100,surge_x1000,robbing_crest_x100 */
    int16_t  mel40_mean_q16[40];    /*  80..159 (40h) quantized 40-band Slaney PCEN Mel mean summary */
    int8_t   mfcc8_delta_q8[16];    /* 160..175 (16b) 8 core MFCCs + 8 delta-MFCCs quantized */
    uint8_t  edge_probs_u8[4];      /* 176..179 (4B)  [p_low200, p_swarm520, p_pipe, p_abscond] */
    int8_t   rssi_snr_gw[2];        /* 180..181 (2b)  gateway LoRa RSSI/SNR (0 at TX) */
    uint16_t crc16_ccitt;           /* 182..183 (H)   CRC-16/CCITT-FALSE over bytes 0..181 */
} apisense_packet_t;

_Static_assert(sizeof(apisense_packet_t) == 184, "apisense_packet_t must be exactly 184 bytes");
_Static_assert(offsetof(apisense_packet_t, crc16_ccitt) == 182, "crc16_ccitt must start at offset 182");

/**
 * @brief Compute CRC-16/CCITT-FALSE (poly=0x1021, init=0xFFFF, no reflection, xorout=0x0000).
 */
static inline uint16_t apisense_crc16_ccitt(const uint8_t *data, size_t len) {
    uint16_t crc = APISENSE_CRC16_INIT;
    if (data == NULL) {
        return crc;
    }
    for (size_t i = 0; i < len; ++i) {
        crc ^= (uint16_t)((uint16_t)data[i] << 8);
        for (int bit = 0; bit < 8; ++bit) {
            if ((crc & 0x8000U) != 0U) {
                crc = (uint16_t)(((crc << 1) ^ APISENSE_CRC16_POLY) & 0xFFFFU);
            } else {
                crc = (uint16_t)((crc << 1) & 0xFFFFU);
            }
        }
    }
    return crc;
}

/**
 * @brief Stamp schema magic (0xB516) and compute trailing CRC-16/CCITT-FALSE over bytes 0..181.
 */
static inline void apisense_packet_finalize_crc(apisense_packet_t *pkt) {
    if (pkt == NULL) {
        return;
    }
    pkt->magic_ver = APISENSE_PACKET_MAGIC;
    pkt->crc16_ccitt = apisense_crc16_ccitt((const uint8_t *)pkt, APISENSE_PACKET_BODY_SIZE);
}

/**
 * @brief Verify schema magic (0xB516) and CRC-16/CCITT-FALSE integrity trailer.
 */
static inline bool apisense_packet_verify_crc(const apisense_packet_t *pkt) {
    if (pkt == NULL || pkt->magic_ver != APISENSE_PACKET_MAGIC) {
        return false;
    }
    const uint16_t expected = apisense_crc16_ccitt((const uint8_t *)pkt, APISENSE_PACKET_BODY_SIZE);
    return pkt->crc16_ccitt == expected;
}

#ifdef __cplusplus
}
#endif

#endif /* APISENSE_PACKET_H */
