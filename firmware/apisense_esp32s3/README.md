# ApiSense Tier-1 ESP32-S3 Hive Acoustic Node (`PRD-16 / BS-SWARM-v5.1`)

Ultra-low-power bioacoustic hive sensor node targeting East African *Apis mellifera scutellata* colonies (KTBH, hollowed log, and Langstroth hives).

## Acoustic & Nyquist Design

- **Raw Capture:** `INMP441` I2S MEMS microphone at **`8,000 Hz`** for `5.0 s` (`40,000` samples) behind a hydrophobic ePTFE membrane and `1.5 mm` stainless-steel anti-propolis mesh guard.
- **Anti-Alias Decimation:** 63-tap symmetric Blackman-windowed sinc FIR low-pass filter (`f_pass = 1,800 Hz`, `f_stop = 2,000 Hz`) followed by `2:1` decimation to **`4,000 Hz`** (`Nyquist = 2,000 Hz`). This eliminates aliasing of the `520–640 Hz` prime-swarm surge and preserves `2·f₀` piping harmonics up to `1,740 Hz`.
- **Spectral Engine:** Streaming `N_FFT = 512`, `hop = 128` (`7.8125 Hz/bin`, `32 ms` hop, `153` frames) with 15th-percentile minimum-statistics noise floor and `2·f₀ - 1.5·f₀ >= 4.0 dB` harmonicity verification.
- **Daily `8 kHz` Health Check (`1×/day`):** Preserves raw `8 kHz` (`Nyquist = 4,000 Hz`) once per UTC day to monitor propolis occlusion (`1.5–3.0 kHz`) and the `3.5–3.9 kHz` cicada interference proxy.
- **Adaptive Duty Cycle:** Nominal **`15 min`** (`96 wakes/day`); escalates to **`2 min`** + `5 s 12 kbps Opus` snippet (`7,500 B`) when `piping_prob >= 0.60` or `swarm_prob >= 0.65`.

## Wiring Pinout Table

| Peripheral | Signal | ESP32-S3 GPIO | Bus / Notes |
|---|---|---:|---|
| **INMP441 MEMS Mic** | `SCK` (BCLK) | `GPIO 4` | I2S0 bit clock (`8 kHz`, 24-bit left-justified) |
| **INMP441 MEMS Mic** | `WS` (LRCLK) | `GPIO 5` | I2S0 word select |
| **INMP441 MEMS Mic** | `SD` (DOUT) | `GPIO 6` | I2S0 serial data in; tie `L/R` to `GND` (left channel) |
| **INMP441 MEMS Mic** | `VDD` / `GND` | `3V3` / `GND` | Switched rail for deep-sleep isolation |
| **DS3231 TCXO RTC** | `SDA` | `GPIO 8` | I2C0 (`0x68`), `4.7 kΩ` pull-up to `3V3` |
| **DS3231 TCXO RTC** | `SCL` | `GPIO 9` | I2C0 (`0x68`), ±2 ppm TCXO disciplined every `6 h` |
| **BME280 Ambient** | `SDA` / `SCL` | `GPIO 8` / `9` | Shared I2C0 (`0x76`) |
| **SX1262 LoRa** | `NSS` (CS) | `GPIO 10` | SPI2 chip select |
| **SX1262 LoRa** | `MOSI` | `GPIO 11` | SPI2 MOSI |
| **SX1262 LoRa** | `SCK` | `GPIO 12` | SPI2 clock |
| **SX1262 LoRa** | `MISO` | `GPIO 13` | SPI2 MISO |
| **SX1262 LoRa** | `RST` | `GPIO 14` | Active-low reset |
| **SX1262 LoRa** | `BUSY` | `GPIO 15` | Busy status input |
| **SX1262 LoRa** | `DIO1` | `GPIO 16` | TX/RX done IRQ |
| **LiFePO4 Battery** | `VBAT_DIV` | `GPIO 1` | `ADC1_CH0` via `100 kΩ / 100 kΩ` divider |

## Nominal Power Budget (`96 wakes/day`, `3.3 V` LiFePO4)

| Subsystem | Duty / Duration per Day | Avg Active Current | Energy (`mAh/day`) |
|---|---|---:|---:|
| Deep sleep (`ESP32-S3` + `DS3231`) | `85,900 s` | `12 µA` | **`0.29`** |
| `INMP441` I2S capture + DMA | `96 × 5.0 s = 480 s` | `20 mA` | **`2.67`** |
| FIR + 512-pt FFT + feature extraction | `96 × 0.35 s = 33.6 s` | `80 mA` | **`0.75`** |
| `SX1262` LoRa TX `184 B` (+14 dBm, SF8) + RX1/2 | `96 × 0.65 s` equiv. | `45 mA` | **`0.78`** |
| Boot / calibration / RTOS wake overhead | `96 wakes` | — | **`0.50`** |
| `DS3231` + `BME280` I2C read | `96 × 0.2 s` | `25 mA` | **`0.13`** |
| Daily `8 kHz` check + 6 h sync ack + DC-DC / cold-night reserve | — | — | **`3.08`** |
| **Total Nominal Design Budget** | **24 h** | **`341.7 µA` avg** | **`8.20 mAh/day`** |

- **Battery Autonomy:** On a `3,200 mAh LiFePO4` cell at 80% usable capacity (`2,560 mAh`):
  `2,560 mAh / 8.20 mAh/day =` **`312.2 days`** (strict bench release gate: `<= 8.5 mAh/day` verified via Nordic PPK2).
- **Daily / Monthly LoRa Bandwidth:** `96 × 184 B = 17.66 KB/day` (`~530 KB/month/hive`).

## 184-Byte Little-Endian Wire Contract (`include/apisense_packet.h`)

Exact parity with `ml/beesound_ai/beesound/multi_horizon.py` (`EDGE_PACKET_FMT = "<HQqIHhhHhHhHHHH8h6H4h40h16b4B2bH"`).

| Offset | Size (B) | Field | C99 Type | Format | Description |
|---:|---:|---|---|---|---|
| `0` | `2` | `magic_ver` | `uint16_t` | `H` | `0xB516` schema identifier |
| `2` | `8` | `hive_id_hash` | `uint64_t` | `Q` | Truncated SHA-256 of canonical UUID `hive_id` |
| `10` | `8` | `device_rtc_utc_ms` | `int64_t` | `q` | `DS3231` TCXO UTC epoch milliseconds |
| `18` | `4` | `seq_num` | `uint32_t` | `I` | Monotonic wake counter |
| `22` | `2` | `flags` | `uint16_t` | `H` | `escalated`, `daily_8khz`, `propolis_warn`, `opus_pending`, `sync_req` |
| `24` | `2` | `ambient_temp_c_x100` | `int16_t` | `h` | `BME280` ambient °C × 100 |
| `26` | `2` | `brood_temp_c_x100` | `int16_t` | `h` | Brood probe °C × 100 (`-32768` absent) |
| `28` | `2` | `battery_mv` | `uint16_t` | `H` | `LiFePO4` rail mV |
| `30` | `2` | `snr_db_x100` | `int16_t` | `h` | Quality gate SNR (dB × 100) |
| `32` | `2` | `flatness_x10000` | `uint16_t` | `H` | Wiener spectral flatness `[0..10000]` |
| `34` | `2` | `hnr_db_x100` | `int16_t` | `h` | Autocorrelation HNR (dB × 100) |
| `36` | `2` | `clipping_bps` | `uint16_t` | `H` | Clipped frames in bps `[0..10000]` |
| `38` | `2` | `cicada_ratio_x100` | `uint16_t` | `H` | `3.5–3.9 kHz` proxy ratio (daily `8 kHz`) |
| `40` | `2` | `aci_x100` | `uint16_t` | `H` | Acoustic Complexity Index × 100 |
| `42` | `2` | `adi_x100` | `uint16_t` | `H` | Acoustic Diversity Index × 100 |
| `44` | `16` | `band_db_x100[8]` | `int16_t[8]` | `8h` | `100-170`, `170-215`, `215-300`, `275-485`, `300-650`, `520-640`, `600-2000`, `1500-3000 Hz` |
| `60` | `12` | `piping_summary[6]` | `uint16_t[6]` | `6H` | `toot_cnt, toot_prom, toot_2f0, quack_cnt, quack_prom, quack_2f0` |
| `72` | `8` | `ferrari_desc[4]` | `int16_t[4]` | `4h` | `centroid_x10, broadening_db_x100, surge_x1000, robbing_crest_x100` |
| `80` | `80` | `mel40_mean_q16[40]` | `int16_t[40]` | `40h` | Quantized 40-band Slaney PCEN Mel mean summary |
| `160` | `16` | `mfcc8_delta_q8[16]` | `int8_t[16]` | `16b` | 8 core MFCCs + 8 Δ-MFCCs quantized |
| `176` | `4` | `edge_probs_u8[4]` | `uint8_t[4]` | `4B` | `[p_low200, p_swarm520, p_pipe, p_abscond]` |
| `180` | `2` | `rssi_snr_gw[2]` | `int8_t[2]` | `2b` | Gateway LoRa RSSI/SNR injection (0 at TX) |
| `182` | `2` | `crc16_ccitt` | `uint16_t` | `H` | CRC-16/CCITT-FALSE (`poly=0x1021, init=0xFFFF`) over bytes `0..181` |

## ESP-IDF Build & Flash Instructions

Requires ESP-IDF `v5.2+`:

```bash
idf.py set-target esp32s3
idf.py menuconfig   # Configure LoRa regional frequency (e.g., EU868 / KE-compatible) & hive_id hash in NVS
idf.py build
idf.py -p /dev/ttyACM0 flash monitor
```

### Bench Verification Checklist

1. Confirm `_Static_assert(sizeof(apisense_packet_t) == 184)` passes at compile time.
2. Verify CRC-16/CCITT-FALSE parity against `beesound.multi_horizon.EdgeAcousticPacket.unpack_bytes()`.
3. Measure 24 h nominal current draw on Nordic PPK2 (`<= 8.5 mAh/day` gate before field deployment).
4. Validate `DS3231` 6 h sync-beacon offset remains `<= ±500 ms` across thermal cycling (`10–40 °C`).
