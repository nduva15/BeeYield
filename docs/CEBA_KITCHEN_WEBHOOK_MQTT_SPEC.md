# CEBA Kitchen Public Webhook & MQTT Ingestion Specification

**Status:** Canonical Implementation Spec (Backend API v1 & MQTT Worker)  
**Scope:** External LoRaWAN (TTN v3 / ChirpStack v4) soil & weather probes, crop-spray schedules, canonical `telemetry_context` normalization, and automatic CEBA JsonLogic Recipe evaluation + Proactive WhatsApp alert dispatch.

---

## 1. Architecture & Ingress Separation

CEBA Kitchen ingestion allows external agricultural hardware gateways (LoRaWAN network servers, field weather/soil stations, and orchard spray-scheduling systems) to stream environmental telemetry and spray-window events into BeeYield's proactive colony intelligence pipeline:

```text
External LoRaWAN (TTN v3 / ChirpStack v4) / Spray Scheduler
   │
   ├──► HTTPS POST /api/v1/kitchen/webhooks/telemetry
   ├──► HTTPS POST /api/v1/kitchen/webhooks/spray-schedule
   │       (Served by BeeYield Backend API service; separate from WhatsApp APISIX route)
   │
   └──► MQTT (TLS 1.2+, QoS 1)
           ├── ceba/v1/{device_id}/telemetry/{probe_type}   (soil | weather | lorawan)
           └── ceba/v1/{device_id}/spray/schedule
                   │
                   ▼
        KitchenIngestionService
           ├─ Fail-closed Auth & Device Binding (ceba_webhook_keys / HMAC + device_registry)
           ├─ Payload Size & Finite Bounds Validation
           ├─ Canonical telemetry_context Normalization (sensors_connected=True)
           ├─ Target Hive Resolution (single hive_id, block hive_ids fan-out, or block:<farm_block>)
           ├─ evaluate_farmer_recipes(...)  [JsonLogic CEBA Recipes Engine + per-hive cooldowns]
           └─ ProactiveWorker.dispatch_hive_alert(...)  [WhatsApp v27.0 24h window / template / EAT quiet hours]
```

### Ingress Isolation Guarantee

* **`k8s/02-apisix-route.yaml` remains strictly locked** to `GET` and `POST` `/whatsapp/webhook` on `ceba-whatsapp-gateway`.
* Public Kitchen webhook routes (`/api/v1/kitchen/webhooks/telemetry` and `/api/v1/kitchen/webhooks/spray-schedule`) are served by the BeeYield Backend API service (`backend/app/api/api_v1/endpoints/kitchen_webhook.py` registered under `settings.API_V1_STR`) and exposed through a dedicated backend API route/gateway rule, never widening the WhatsApp APISIX route.
* Internal workers (`ceba-inbound-worker`, `rabbitmq`, `framesense-v2`, `KitchenMqttIngestor`) remain strictly internal (`ClusterIP` / outbound broker client only).

---

## 2. Public HTTP Webhook Endpoints

### 2.1 Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/kitchen/webhooks/telemetry` | Ingest LoRaWAN (TTN v3, ChirpStack v4) or canonical JSON soil/weather probe telemetry. |
| `POST` | `/api/v1/kitchen/webhooks/spray-schedule` | Ingest orchard/crop agrochemical spray-window schedules and hazard notifications. |

Both endpoints accept `application/json` (UTF-8) with optional trailing slash support matching FastAPI router conventions.

### 2.2 Fail-Closed Authentication & Tenant Binding

Every request MUST authenticate fail-closed before any payload field is trusted:

1. **Option A — Per-User Webhook Key (`X-CEBA-Webhook-Key` or `Authorization: Bearer ceba_wh_...`)**:
   * The raw key (`ceba_wh_...`) is SHA-256 hashed (`key_hash`) and looked up in `ceba_webhook_keys` (`supabase/migrations/20261218050000_ceba_poke_v2_kitchen_keys_and_timezones.sql`) where `revoked = false`.
   * Hash comparison uses constant-time `hmac.compare_digest`.
   * Resolves verified `{user_id, farmer_id, role, scopes}`.
   * Requires scope `ingest:telemetry` (or role `field_officer`, `agronomist`, `coop_admin`, `developer`). Missing/revoked/invalid keys return **HTTP `401`**; valid keys lacking required scope return **HTTP `403`**.
2. **Option B — HMAC-SHA256 Payload Signature (`X-CEBA-Signature`) + Bound Device**:
   * Header format: `X-CEBA-Signature: sha256=<lowercase_hex_digest>`.
   * Computed as `HMAC-SHA256(CEBA_KITCHEN_SIGNING_SECRET, raw_request_body)` and verified using constant-time `hmac.compare_digest`.
   * Because an HMAC secret verifies origin integrity but does not identify a tenant on its own, Option B **MUST** extract `device_id` (from top-level `device_id`, TTN `end_device_ids.device_id` / `dev_eui`, or ChirpStack `deviceInfo.devEui`) and resolve it in `device_registry`.
   * Missing/invalid signature, unset `CEBA_KITCHEN_SIGNING_SECRET`, missing `device_id`, or unknown/unregistered `device_id` returns **HTTP `401`**.
   * This applies equally to both `/telemetry` and `/spray-schedule`: `/spray-schedule` requires `X-CEBA-Webhook-Key` OR (`X-CEBA-Signature` + `device_id` bound in `device_registry`).

3. **Zero-Trust Payload Identity Rule**:
   * Incoming JSON fields such as `farmer_id` or `user_id` are **NEVER** trusted for tenant identity or authorization.
   * Tenant `farmer_id` is ALWAYS derived from the verified `ceba_webhook_keys` owner or the verified `device_registry` binding.
   * If both a webhook key and a registered `device_binding` are present and their `farmer_id` owners differ, the request fails closed with **HTTP `403`**.

### 2.3 Body Size Cap, Rate Limiting & Bounds Validation

1. **Raw Body Size Cap (`262144` bytes = 256 KB)**:
   * Checked on `Content-Length` (if supplied) AND on actual `raw_body` bytes **before** JSON parsing.
   * Requests exceeding `262144` bytes return **HTTP `413 Payload Too Large`**.
2. **Per-Device / Per-Tenant Rate Limiting**:
   * Sliding-window rate limit keyed by verified `(farmer_id, device_id)` (default `120` requests / `60` seconds per device/tenant).
   * Exceeding the window returns **HTTP `429 Too Many Requests`**.
3. **Malformed JSON & Finite Numeric Validation**:
   * Non-JSON or non-object bodies return **HTTP `400 Bad Request`**.
   * Non-finite floats (`NaN`, `Infinity`, `-Infinity`), booleans passed to numeric fields, or out-of-range metrics (e.g., `soil_moisture_pct` outside `[0, 100]`, `humidity_pct` outside `[0, 100]`, negative `wind_kph`/`precip_mm`/`reentry_hours`) return **HTTP `422 Unprocessable Entity`**.

---

## 3. MQTT Broker Ingestion Contract

### 3.1 Transport & Topic Grammar

* **Broker Transport**: TLS 1.2+ (`mqtts://` in production), **QoS 1** (at-least-once delivery), UTF-8 JSON payload, **maximum payload size `65536` bytes (64 KB)**.
* **Allowed Topics** (under `topic_prefix = "ceba/v1"`):
  1. `ceba/v1/{device_id}/telemetry/{probe_type}` where `{probe_type}` ∈ `{"soil", "weather", "lorawan"}`.
  2. `ceba/v1/{device_id}/spray/schedule`.
* Wildcard topic characters (`+`, `#`), empty path segments, path traversal (`..`), or unrecognized suffixes are rejected fail-closed.

### 3.2 MQTT Security & Consistency Rules

1. **Device Registry Binding (Fail-Closed)**:
   * `device_registry` maps `{device_id}` → `{farmer_id, hive_id, hive_ids, farm_block, crop, bloom_stage}`.
   * Messages for unknown/unregistered `{device_id}` are **dropped/quarantined** immediately; the ingestor never guesses or defaults a tenant.
2. **Topic-vs-Payload `device_id` Consistency**:
   * If the decoded JSON payload includes any device identifier (`device_id`, `dev_eui`, `devEUI`, `end_device_ids.device_id`, `end_device_ids.dev_eui`, or `deviceInfo.devEui`), it **MUST** match the topic `{device_id}` (case-insensitive normalization for hex EUIs or exact match). Any mismatch fails closed and drops the message.
3. **Multi-Hive `farm_block` Fan-Out & Fallback**:
   * When a telemetry probe or spray schedule targets a `farm_block` without a single explicit `hive_id`:
     1. If `device_binding.hive_ids` is a non-empty list, fan out recipe evaluation and alert dispatch across every `hive_id` in `device_binding.hive_ids` (each evaluated against its own per-hive cooldown `(recipe_id, hive_id)`).
     2. Otherwise, fall back to synthetic block target `hive_id = f"block:{farm_block}"` (or `f"device:{device_id}"` if neither `hive_id` nor `farm_block` is configured).

---

## 4. Canonical `telemetry_context` Mapping

All normalized inputs populate a canonical `telemetry_context` dictionary aligned 1:1 with `ALLOWED_VARIABLES` in `backend/app/services/ceba_recipes_engine.py`, always setting `sensors_connected = True`:

### 4.1 LoRaWAN / Soil / Weather Probe Fields

| Source Aliases (TTN `decoded_payload`, ChirpStack `object`/`objectJSON`, Flat) | Canonical `telemetry_context` Key | Constraints / Notes |
|---|---|---|
| `soil_moisture_pct`, `soil_moisture`, `soilMoisturePct` | `soil_moisture_pct` | `float` in `[0.0, 100.0]` |
| `soil_temp_c`, `soil_temperature_c`, `soilTempC` | `soil_temp_c` | `float` in `[-40.0, 85.0]` |
| `soil_ec_ds_m`, `soil_ec`, `soilEcDsM`, `ec_ds_m` | `soil_ec_ds_m` | `float` in `[0.0, 50.0]` |
| `ambient_temp_c`, `ambientTempC`, `temp_c`, `temperature_c`, `temp` | `ambient_temp_c` | `float` in `[-40.0, 85.0]` |
| `humidity_pct`, `humidityPct`, `humidity`, `rh_pct` | `humidity_pct` | `float` in `[0.0, 100.0]` |
| `wind_kph`, `windKph`, `wind_speed_kph`, `wind` | `wind_kph` | `float` in `[0.0, 300.0]` |
| `precip_mm`, `precipMm`, `rain_mm`, `rainfall_mm`, `precipitation_mm` | `precip_mm` | `float` in `[0.0, 2000.0]` |
| `ndvi`, `ndvi_1500m` | `ndvi` | `float` in `[-1.0, 1.0]` |
| `solar_irradiance_wm2`, `solarIrradianceWm2`, `solar_wm2` | `solar_irradiance_wm2` | `float` in `[0.0, 2000.0]` |
| `valve_open`, `valveOpen`, `irrigation_valve_open` | `valve_open` | `bool` |
| `bloom_stage`, `bloomStage` | `bloom_stage` | lowercased string |
| `crop` (or `device_binding.crop`) | `crop` | lowercased string |
| `block`, `farm_block`, `farmBlock` (or `device_binding.farm_block`) | `block`, `farm_block` | string |
| `sensors_connected` | `sensors_connected` | always `True` |

### 4.2 Crop Spray Schedule Fields

| `CropSpraySchedulePayload` Field | Canonical `telemetry_context` Key | Notes |
|---|---|---|
| `spray_window_active` | `spray_window_active` | `bool` (default `True`) |
| `chemical_name` | `spray_chemical` | trimmed string |
| `reentry_hours` | `spray_reentry_hours` | `float` in `[0.0, 720.0]` |
| `hazard_tier` | `spray_hazard_tier` | `"low"`, `"moderate"`, `"high"`, `"bee_toxic"` |
| `crop` | `crop` | lowercased string |
| `block` / `farm_block` | `block`, `farm_block` | string |
| `bloom_stage` | `bloom_stage` | optional lowercased string |
| *(constant)* | `sensors_connected` | always `True` |

---

## 5. Recipe Evaluation & Proactive Dispatch Flow

For each resolved target `hive_id` under the verified `farmer_id`:

1. Set `telemetry_context["hive_id"] = hive_id`.
2. Call `evaluate_farmer_recipes(farmer_id=farmer_id, hive_id=hive_id, telemetry_context=telemetry_context, repo=recipe_repo, now_utc=now_utc)`.
   * Respects `MAX_AST_DEPTH = 6`, `ALLOWED_OPS`, `ALLOWED_VARIABLES`, null-safe comparisons, and per-hive cooldowns `(recipe_id, hive_id)` in `ceba_recipe_triggers`.
3. For every `RecipeAlert` returned, call `await proactive_worker.dispatch_hive_alert(alert, farmer_id=farmer_id, now_utc=now_utc)` (when `proactive_worker` is configured).
   * `ProactiveWorker.dispatch_hive_alert` routes through verified WhatsApp v27.0 sessions (`wa_farmer_sessions`), enforces per-recipe `cooldown_minutes` (`wa_alert_cooldowns`), respects EAT quiet hours (`21:00–05:00 EAT` except `CRITICAL`), and clears `cooldown_until` on send failure so failed sends never suppress retries.
4. Return `KitchenIngestionResult` summarizing normalized `telemetry_context`, target `hive_ids`, `alerts_triggered`, and `dispatch_results`.
