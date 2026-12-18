# Poke.com Research & CEBA AI Proactive, Agentic, Multi-Channel Architecture (`BY-CEBA-POKE-v1.0`)

**Status:** Active Architecture & Research Specification  
**Depends On:** `PRD-09` (`BY-DATA-CEBA-v1.0`), `api/_whatsapp_ceba.py`, `api/_beegpt.py`, Supabase Multi-Tenant RLS Isolation  
**Strict Hardware Boundary:** `sensors_connected: false` (**ZERO fabricated IoT telemetry**). Every CEBA AI reply, proactive briefing, alert, recipe evaluation, and agentic action uses ONLY real per-user records (`apiaries`, `hives`, `inspections`, `notes`, `tasks`, `harvests`, `user_hourly_hive_datapoints`, `user_daily_reports`) and live weather/forage feeds.

---

## 1. Executive Summary

Historically, agricultural AI assistants have behaved as **reactive web chat widgets**: a beekeeper had to open a browser, navigate to a dashboard, and type a prompt before receiving guidance. **Poke** (`poke.com`, created by The Interaction Company and acquired by Cognition) demonstrated a fundamentally different paradigm for personal AI assistants:

1. **Live natively inside the messaging threads users already check** (Apple Messages/iMessage, WhatsApp, Telegram, SMS/RCS) instead of trapping value inside a standalone web app.
2. **Initiate high-signal outreach first ("Texts You First")** via scheduled briefings, background watchers, and event-driven triggers—while respecting cadence, quiet hours, and deduplication.
3. **Turn natural-language preferences into durable "Recipes"** (`poke.com/kitchen`, `pokerecipebook.com`, `/api/v1/inbound/api-message`) configurable from both chat threads and a visual hub.
4. **Act as a conversational execution engine** that performs real account mutations directly from short text turns rather than merely answering questions.
5. **Maintain persistent cross-session memory** so preferences, yard facts, and recurring goals compound across sessions without leaking across tenants.

This document synthesizes verified research on Poke.com's architecture and maps all five core patterns cleanly onto **CEBA AI** inside **BeeYield**, preserving strict per-user Supabase Row Level Security (`(SELECT auth.uid()) = user_id`), bilingual English/Kiswahili (`EN/SW`) mobile ergonomics, and apicultural biosecurity invariants.

---

## 2. Verified Poke.com Research & Pattern Synthesis

### 2.1 Primary Sources & Ecosystem References
- **Official Product & Developer Endpoints:**
  - Poke Home & Messaging Positioning: `https://poke.com`
  - Poke Kitchen (recipe builder, onboarding & API keys): `https://poke.com/kitchen`
  - Integrations & Custom Connectors: `https://poke.com/integrations/new`
  - Programmatic Inbound Event API: `https://poke.com/api/v1/inbound/api-message`
- **Ecosystem, Documentation & Technical Coverage:**
  - Poke Recipe Book (shareable preset blueprints & workflows): `https://pokerecipebook.com`
  - Agent Switchboard (inbound webhook & event-routing documentation): `https://agentswitchboard.dev`
  - TechCrunch (Apple Messages for Business approval, iMessage-native agent UX, and Poke Recipes launch coverage)
  - The Rundown AI (`therundown.ai`), Observer, Hypertools (`hypertools.so`), AI Agents List (`aiagentslist.io`), and Legend Memory (`legendmemory.ai`) analyses of Poke's *"Texts You First"* background loops, cross-session memory, and messaging-native ergonomics.

### 2.2 The Five Core Architectural Patterns of Poke.com

| # | Poke.com Pattern | How Poke Operates | How CEBA AI Adopts It in BeeYield |
|---|---|---|---|
| **1** | **Messaging-Native Multi-Channel Presence** | Lives inside iMessage (Apple Messages for Business), WhatsApp, Telegram, and SMS/RCS as a regular contact with concise mobile formatting and unified thread normalization. | `api/_messaging_channels.py` provides a `ChannelAdapter` abstraction across `whatsapp`, `sms`, `telegram`, and `imessage`, backed by `ceba_channel_bindings` and `ceba_messages` with cryptographic webhook verification and honest `dry_run` parity. |
| **2** | **Proactive Outreach ("Texts You First")** | Runs background cron loops and event watchers that text the user unprompted for morning briefings, urgent alerts, and due reminders—gated by quiet hours and deduplication. | `api/_ceba_recipes.py` evaluates real user weather, hourly datapoints, forage dearth risk, and due tasks via `/api/v1/messaging/cron/proactive`, `/api/v1/whatsapp/cron/daily-briefings`, and `/api/v1/messaging/proactive/run`, recorded in `ceba_proactive_runs`. |
| **3** | **User-Defined Automations & Recipes** | Combines one-tap preset templates (`poke.com/kitchen`, `pokerecipebook.com`), natural-language conditional rules, and external inbound webhooks (`/api/v1/inbound/api-message`). | `ceba_automations` stores preset recipes (5 built-in apiculture blueprints), NL-parsed rules (`parse_natural_language_recipe`), and webhook-triggered workflows via `POST /api/v1/messaging/inbound/api-message` and the `Recipes & Automations` dashboard tab. |
| **4** | **Conversational Agentic Tool Execution** | Executes real account actions directly from chat turns (scheduling, notes, preferences, automation control) rather than read-only Q&A. | `api/_ceba_agent_tools.py` executes strictly `user_id`-scoped actions (`log_inspection`, `add_note`, `create_task`, `complete_task`, `update_preferences`, `manage_recipe`, `manage_memory`) and audits every call in `ceba_action_logs`. |
| **5** | **Persistent Cross-Session Memory & Relevance Engine** | Retains user preferences, facts, habits, and goals across sessions with explicit inspect/edit/forget controls. | `api/_ceba_memory.py` + `ceba_memories` persists explicit & extracted facts (`preference`, `apiary_fact`, `hive_fact`, `schedule`, `goal`, `general`), injects relevant memories into `api/_beegpt.py` (bypassing guest cache), and surfaces Memory controls in `WhatsAppHubView.tsx`. |

---

## 3. End-to-End System Architecture

```
+-----------------------------------------------------------------------------+
|                         EXTERNAL MESSAGING CHANNELS                         |
|  WhatsApp (Meta/Twilio) | SMS (Twilio/AT) | Telegram Bot | iMessage Relay   |
+------------+--------------------+----------------+---------------+----------+
             | Verified Webhooks (HMAC-SHA256 / Twilio / Secret Token)
             v
+-----------------------------------------------------------------------------+
|               UNIFIED CHANNEL ROUTER  (api/_messaging_channels.py)          |
|  - Address normalization (E.164, @user/chat_id, iMessage email/phone)       |
|  - Provider detection & honest `dry_run` dispatch                           |
|  - System commands (STOP, START, BRIEF, STATUS, 1/Kweli, 2/Sio Kweli, OTP)   |
|  - Rate limiting (check_rate_limit) + Provider Message ID deduplication       |
+------------+----------------------------------------+-----------------------+
             |                                        ^
             v                                        | Format & Dispatch
+-----------------------------+     +-----------------------------------------+
| PERSISTENT MEMORY ENGINE    |     | PROACTIVE OUTREACH & RECIPE ENGINE      |
| (api/_ceba_memory.py)       |     | (api/_ceba_recipes.py)                  |
| - extract_memory_candidates |     | - 5 Apiculture Preset Recipes           |
| - retrieve_relevant_memories|     | - parse_natural_language_recipe         |
| - ceba_memories table       |     | - Quiet hours + Cooldown + dedupe_key   |
+------------+----------------+     | - /cron/proactive & /inbound/api-message|
             |                      +-----------------+-----------------------+
             v                                        ^
+-----------------------------------------------------+-----------------------+
|          CONVERSATIONAL AGENTIC TOOL ROUTER  (api/_ceba_agent_tools.py)     |
|  - Deterministic NL fast-path + structured execute_agent_tool               |
|  - Scoped strictly to verified `user_id` (zero cross-tenant writes)         |
|  - Tools: log_inspection, add_note, create_task, complete_task,             |
|           update_preferences, manage_recipe, manage_memory                  |
|  - Audited in public.ceba_action_logs                                       |
+------------+----------------------------------------------------------------+
             | Fallback Q&A when turn is conversational advice
             v
+-----------------------------------------------------------------------------+
|                CEBA AI / BEEGPT ENGINE  (api/_beegpt.py)                    |
|  - Grounded strictly in real user apiaries, hives, hourly datapoints,       |
|    daily reports, weather, notes, tasks, and user memories                  |
|  - Preserves `sensors_connected: false` (never cached in guest cache)       |
+-----------------------------------------------------------------------------+
             |
             v
+-----------------------------------------------------------------------------+
|            SUPABASE POSTGRESQL  (Strict Per-User RLS + FORCE RLS)           |
|  New: ceba_channel_bindings, ceba_messages, ceba_automations,               |
|       ceba_memories, ceba_proactive_runs, ceba_action_logs                  |
|  Existing: apiaries, hives, inspections, notes, tasks,                      |
|            user_hourly_hive_datapoints, user_daily_reports,                 |
|            whatsapp_user_settings, whatsapp_messages                        |
+-----------------------------------------------------------------------------+
```

---

## 4. Detailed Pattern Mapping to BeeYield CEBA AI

### 4.1 Pattern 1 — Messaging-Native Multi-Channel Presence (`api/_messaging_channels.py`)

Poke's primary insight is meeting the user inside their native messaging app rather than adding another app to remember. In East African and global beekeeping workflows, field apiary operators frequently work in low-bandwidth areas using WhatsApp, SMS, Telegram, or iMessage.

- **Unified Channel Abstraction (`whatsapp`, `sms`, `telegram`, `imessage`)**:
  - **Address Normalization (`normalize_channel_address`)**:
    - `whatsapp` & `sms`: Strips `whatsapp:` / `sms:` prefixes, normalizes Kenyan local formats (`07xx`, `01xx`, `2547xx`) into strict E.164 (`+254...`).
    - `telegram`: Accepts numeric `chat_id` (including negative group IDs like `-100123456`) or valid Telegram `@username` handles (`[A-Za-z0-9_]{5,32}`).
    - `imessage`: Strips `imessage:` prefix and validates E.164 phone numbers or RFC-style email handles (`^[^@\s]+@[^@\s]+\.[^@\s]+$`).
  - **Provider Detection (`detect_channel_provider`) & Honest `dry_run` Mode**:
    - `whatsapp`: `meta_cloud` -> `twilio` -> `dry_run` (preserving `api/_whatsapp_ceba.py` behavior).
    - `sms`: `twilio_sms` -> `africastalking` -> `dry_run`.
    - `telegram`: `telegram_bot` (`TELEGRAM_BOT_TOKEN`) -> `dry_run`.
    - `imessage`: `imessage_relay` (`IMESSAGE_RELAY_URL` + `IMESSAGE_RELAY_SECRET` or `APPLE_MFB_TOKEN`) -> `dry_run`.
    - When live provider credentials are absent, deliveries are honestly recorded with `provider: "dry_run"` and `status: "dry_run"`—never faking external delivery receipts.
  - **Channel-Specific Mobile Formatting (`format_for_channel`)**:
    - `whatsapp`: Up to 3,800 chars per chunk, `*bold*` emphasis, Markdown tables converted to scannable bullet lines.
    - `sms`: Strips Markdown tokens to clean plain UTF-8/ASCII text, chunked `<= 1,500` chars to avoid multi-part carrier truncation.
    - `telegram`: Clean Markdown/plain chunks `<= 4,000` chars.
    - `imessage`: Clean conversational mobile chunks `<= 3,500` chars.
  - **Backward Compatibility**: All 11 `/api/v1/whatsapp/*` endpoints and `api/_whatsapp_ceba.py` monkeypatch seams (`_verify_bearer_user`, `generate_beegpt_completion`, `send_whatsapp_text`) remain intact while mirroring verified settings and messages cleanly into `ceba_channel_bindings` and `ceba_messages`.

### 4.2 Pattern 2 — Proactive Outreach / "Texts You First" (`api/_ceba_recipes.py`)

Unlike reactive chatbots, Poke proactively texts the user when scheduled briefings arrive or monitored conditions cross a threshold.

- **Unprompted Initiation Paths**:
  1. **Scheduled Cron**: `POST /GET /api/v1/messaging/cron/proactive` (wired in `vercel.json` at `0 7 * * *` alongside `/api/v1/whatsapp/cron/daily-briefings`), protected by `_is_valid_cron_or_admin` (returning `404` when unauthorized).
  2. **Dashboard / User Trigger**: `POST /api/v1/messaging/proactive/run` evaluates all enabled triggers for the authenticated user without requiring a prior inbound message.
  3. **External Event Webhook**: `POST /api/v1/messaging/inbound/api-message` (analogous to `https://poke.com/api/v1/inbound/api-message`) evaluates incoming telemetry/event payloads and initiates outbound messaging if rules or thresholds fire.
- **Channel Fallback Compatibility**: Resolves the user's verified enabled binding in `ceba_channel_bindings` (honoring `channel_override` or `channel_preference`), and falls back to verified enabled `whatsapp_user_settings` when a legacy WhatsApp user has not yet migrated into `ceba_channel_bindings`.
- **Anti-Spam & Safety Gates**:
  - **Quiet Hours (`quiet_hours_start`, `quiet_hours_end`)**: Suppresses non-urgent proactive messages during the user's configured sleep window (recording `suppressed_quiet_hours` in `ceba_proactive_runs`), while allowing `force=True` or `critical_bypass=True` for severe apicultural emergencies (storm wind gusts, `< 12°C` cold stress, `>= 37.5°C` extreme heat).
  - **Cooldown (`cooldown_minutes`, default `360`)**: Prevents repeated threshold flapping (`suppressed_cooldown`).
  - **Idempotent Deduplication (`dedupe_key`)**: Unique constraint `UNIQUE (user_id, dedupe_key)` in `ceba_proactive_runs` ensures duplicate cron ticks or retries never double-text the beekeeper. For scheduled recipes, `schedule_hour <= now_utc.hour` paired with a same-day `dedupe_key` (`recipe:<id>:<YYYY-MM-DD>`) guarantees daily cron execution fires reliably once per day.

### 4.3 Pattern 3 — User-Defined Automations & Recipes (`ceba_automations` + `WhatsAppHubView.tsx`)

Inspired by `poke.com/kitchen` and `pokerecipebook.com`, BeeYield provides both **one-tap apiculture recipe blueprints** and a **natural-language conditional rule builder**:

- **Five Built-In Preset Recipes (`GET /api/v1/messaging/recipes/presets`)**:
  1. `morning_apiary_brief`: Daily morning weather, flight window, and colony status briefing (`trigger_type="schedule"`, `schedule_hour=7`, `action_type="send_briefing"`).
  2. `high_wind_heat_alert`: Event-driven alert when wind `>= 25 km/h`, temp `>= 36°C`, temp `< 12°C`, or rain `>= 1.5 mm` (`trigger_type="weather_threshold"`, `action_type="send_alert"`).
  3. `forage_dearth_watch`: Alert when `forage_dearth_risk == "high"` or Sentinel-2 `ndvi_forage_1500m < 0.30` (`trigger_type="forage_dearth"`, `action_type="send_alert"`).
  4. `due_inspection_reminder`: Reminder when pending `tasks` are due within 24 hours or overdue (`trigger_type="task_due"`, `action_type="send_alert"`).
  5. `hourly_telemetry_digest`: Digest of `user_hourly_hive_datapoints` optimal flight hours and microclimate (`trigger_type="hourly_datapoint"`, `action_type="send_briefing"`).
- **Natural-Language Recipe Parser (`parse_natural_language_recipe`)**:
  - Converts plain English/Swahili sentences from either messaging threads or the dashboard into structured `ceba_automations` rows—for example:
    - *"Every morning at 6am send me a Swahili briefing"* -> `schedule`, `schedule_hour=6`, `send_briefing`
    - *"Alert me on Telegram if wind > 25 km/h"* -> `weather_threshold`, `{"wind_kph_gte": 25}`, `channel_preference="telegram"`
    - *"Text me when temperature drops below 12C"* -> `weather_threshold`, `{"temp_c_lt": 12}`
    - *"Remind me about due hive tasks"* -> `task_due`, `{"due_within_days": 1}`
    - *"Alert me if forage dearth risk is high or NDVI < 0.3"* -> `forage_dearth`, `{"ndvi_lt": 0.30, "dearth_risk": "high"}`
- **External Event Trigger (`POST /api/v1/messaging/inbound/api-message`)**:
  - Directly mirrors `https://poke.com/api/v1/inbound/api-message`. External scripts, weather workers, or partner hooks authenticated with either a user `Bearer` JWT or `Bearer CRON_SECRET` (with explicit `user_id`) can inject structured event context and trigger proactive evaluation/outreach.

### 4.4 Pattern 4 — Conversational Agentic Tool Execution (`api/_ceba_agent_tools.py`)

Poke differentiates itself from Q&A bots by executing real account actions inside messaging threads. CEBA AI implements a deterministic, zero-hallucination tool router (`detect_and_execute_agent_turn` + `execute_agent_tool`) with every call audited in `public.ceba_action_logs`:

| Tool Name | Target Table(s) | Behavior & Safety Guardrails |
|---|---|---|
| `log_inspection` | `public.inspections` | Resolves `hive_id` strictly from the user's owned `hives` (`id`, `hive_code`, or `nickname`, or single unambiguous hive). Returns `status: "rejected"` with guidance if the user has zero hives or references an unknown hive—never hits a raw FK error. Writes `inspection_date` and keeps `sensors_connected: False`. |
| `add_note` | `public.notes` | Resolves optional owned `apiary_id` / `hive_id` and records field observations (`title`, `content`, `category`, `priority`). |
| `create_task` | `public.tasks` | Resolves optional owned `apiary_id` / `hive_id`, sets `status="pending"`, `is_completed=False`, and defaults `due_date` to today UTC (`YYYY-MM-DD`, or tomorrow UTC for `"tomorrow"`) to satisfy `tasks.due_date DATE NOT NULL`. |
| `complete_task` | `public.tasks` | Marks matching owned task (`task_id` or title substring) as `status="completed"`, `is_completed=True`, `completed_at=now`. |
| `update_preferences` | `public.ceba_channel_bindings` (+ `whatsapp_user_settings` sync) | Updates `preferred_language`, `daily_briefing_hour`, `daily_briefing_enabled`, `weather_alerts_enabled`, `hive_alerts_enabled`, `hourly_report_enabled`, `quiet_hours_start`, `quiet_hours_end`, `proactive_enabled`, `enabled`. |
| `manage_recipe` | `public.ceba_automations` | `create` (preset or natural-language rule), `list`, `pause`, `resume`, or `delete` scoped to `user_id`. |
| `manage_memory` | `public.ceba_memories` | `save`, `list`, or `forget` scoped to `user_id`, clamping `category` strictly to `'preference' \| 'apiary_fact' \| 'hive_fact' \| 'schedule' \| 'goal' \| 'general'`. |

- **Disabled-Chat Guardrail**: When `ceba_chat_enabled` is `False` on a channel binding, both natural-language Q&A turns and conversational agentic tool turns are blocked with the disabled-chat system notice, while explicit system/verdict commands (`STOP`, `START`, `BRIEF`, `STATUS`, `1`, `2`) continue operating.
- **Plain Q&A Pass-Through**: When a message is general apicultural Q&A (e.g., *"How should I protect my hives from siafu?"*), `detect_and_execute_agent_turn` returns `None`, allowing `generate_beegpt_completion(...)` to respond with full domain grounding and retrieved memories.

### 4.5 Pattern 5 — Persistent Cross-Session Memory & Relevance Engine (`api/_ceba_memory.py` + `api/_beegpt.py`)

Poke maintains durable memory across sessions so users never repeat themselves:

- **Deterministic Extraction (`extract_memory_candidates`)**: Detects safe preference and apiary/hive facts in English and Kiswahili (`"Remember that ..."`, `"I prefer ..."`, `"My primary apiary is ..."`, `"Always alert me in Swahili"`, `"Kumbuka ..."`, `"Napendelea ..."`) while never storing raw secrets or tokens.
- **Per-User Storage & Relevance Ranking (`retrieve_relevant_memories`)**: Ranks pinned (`is_pinned = true`), keyword-matched, and recently updated rows in `ceba_memories` strictly filtered by `user_id`, updating `last_used_at` on retrieval.
- **Prompt & Cache Isolation in `api/_beegpt.py`**:
  - `compact_telemetry_context` preserves capped `memories` (`[:12]`), `recentNotes` (`[:5]`), and `pendingTasks` (`[:8]`) for linked users while maintaining `sensors_connected: False`.
  - `_has_private_or_live_context` treats `"memories"`, `"recentNotes"`, and `"pendingTasks"` as private context so responses containing user memory are **never** placed into `_GENERAL_RESPONSE_CACHE`.
  - `build_beegpt_system_prompt` renders `Persistent User Memories` (plus `Recent Notes` / `Pending Tasks`) only when `not is_guest`, guaranteeing zero cross-user or guest memory leakage.

---

## 5. Supabase Database Schema & Strict RLS Architecture

Migration file: `supabase/migrations/20261218040000_ceba_poke_messaging_automations_memory.sql`

### 5.1 Six New Tables

1. **`public.ceba_channel_bindings`**: Stores per-user channel links (`UNIQUE (user_id, channel)` and `UNIQUE (channel, address)`), OTP verification hashes (`verification_code_hash`, `verification_expires_at`), cadence toggles (`daily_briefing_enabled`, `daily_briefing_hour`, `proactive_enabled`), `preferred_language` (`en`/`sw`/`auto`), and `quiet_hours_start`/`quiet_hours_end`.
2. **`public.ceba_messages`**: Unified inbound/outbound audit log across `whatsapp`, `sms`, `telegram`, and `imessage`, with partial unique index on `(channel, provider_message_id) WHERE provider_message_id IS NOT NULL` for webhook idempotency.
3. **`public.ceba_automations`**: Stores preset, natural-language, and custom recipes with `trigger_type`, `condition_json`, `natural_language_rule`, `action_type`, `action_payload`, `channel_preference`, `schedule_hour`, `cooldown_minutes`, and `enabled`.
4. **`public.ceba_memories`**: Cross-session durable facts (`UNIQUE (user_id, memory_key)`), category enum (`preference`, `apiary_fact`, `hive_fact`, `schedule`, `goal`, `general`), `confidence`, `is_pinned`, and `last_used_at`.
5. **`public.ceba_proactive_runs`**: Proactive execution & suppression audit trail (`UNIQUE (user_id, dedupe_key)`) tracking `sent`, `dry_run`, `suppressed_quiet_hours`, `suppressed_cooldown`, `suppressed_disabled`, and `failed`.
6. **`public.ceba_action_logs`**: Audit log of every agentic tool invocation (`channel`, `tool_name`, `arguments_json`, `result_json`, `status`, `target_table`, `target_id`).

### 5.2 Tenant Isolation & Supabase Security Advisor Compliance

Every table in `20261218040000_ceba_poke_messaging_automations_memory.sql` enforces:
- `ENABLE ROW LEVEL SECURITY` **and** `FORCE ROW LEVEL SECURITY`.
- Explicit `REVOKE ALL ON public.<tbl> FROM PUBLIC, anon;` followed by `GRANT SELECT, INSERT, UPDATE, DELETE ON public.<tbl> TO authenticated;` and `GRANT ALL ON public.<tbl> TO service_role;`.
- **Single InitPlan-wrapped authenticated policy per table**:
  `FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id)` — eliminating per-row `auth.uid()` re-evaluation and preventing any cross-user reads or writes.
- **Explicit `service_role` policy**:
  `FOR ALL TO service_role USING (true) WITH CHECK (true)` for backend cron and verified webhook execution, with **zero** `USING (true)` policies granted to `anon`, `authenticated`, or `public`.
- `update_updated_at_column()` triggers on `ceba_channel_bindings`, `ceba_automations`, and `ceba_memories`, guarded by a `pg_proc` existence check.

---

## 6. Security, Data Grounding, Biosecurity & Bilingual Invariants

### 6.1 Inbound & Endpoint Security Controls
- **User Endpoints**: Every `/api/v1/messaging/*` user route (including `/recipes/presets`) enforces JWT authentication via `_verify_bearer_user`, returning `401` when absent/invalid. `user_id` is always derived from the verified JWT or verified channel binding—never trusted from unauthenticated request bodies.
- **Channel Address Hijack Prevention**: `PUT /api/v1/messaging/channels/{channel}` and `POST /api/v1/messaging/channels/{channel}/verify/request` reject with `409 Conflict` if the normalized `address` is already verified/owned by a different `user_id`.
- **Fail-Closed Webhook Verification**:
  - `whatsapp`: Meta `X-Hub-Signature-256` (HMAC-SHA256) and Twilio `X-Twilio-Signature` (HMAC-SHA1).
  - `sms`: Fail-closed `401` unless either a valid `X-Twilio-Signature` (`TWILIO_AUTH_TOKEN`) or constant-time `X-AT-Webhook-Secret` (`AFRICASTALKING_WEBHOOK_SECRET`) is verified.
  - `telegram`: Constant-time `hmac.compare_digest` on `X-Telegram-Bot-Api-Secret-Token` against `TELEGRAM_WEBHOOK_SECRET` (`401` on missing/mismatch).
  - `imessage`: Constant-time `X-iMessage-Signature` (`sha256=<hex>` HMAC-SHA256 over raw body) or `X-Relay-Secret` against `IMESSAGE_WEBHOOK_SECRET` (`401` on missing/mismatch).
- **OTP & Rate Limiting**: `dry_run_code` is exposed ONLY when the channel provider is `dry_run` (never when live credentials exist). Sensitive verification, dispatch, tool execution, proactive run, and inbound API routes enforce `check_rate_limit` (`429`).
- **CORS & Cron Protection**: All endpoints apply `strict_cors_headers(request)`, and `/api/v1/messaging/cron/proactive` uses `_is_valid_cron_or_admin` (returning `404` when unauthorized).

### 6.2 Strict Real-Data Grounding (`sensors_connected: false`)
- In accordance with `PRD-09`, hardware IoT hive sensors are not connected unless verified hardware reports.
- `sensors_connected` is strictly `False` (`false` in JSON) across all channel contexts, proactive runs, agentic tool outputs, and CEBA prompt payloads.
- CEBA AI never fabricates internal brood temperature, internal humidity, hive weight, or acoustic telemetry; missing weather or satellite datapoints cause recipe evaluators to return `missing_ground_truth` rather than guessing.

### 6.3 Apicultural Safety & Biosecurity Invariants
- Never recommend synthetic miticides or chemical acaricides during an active honey/nectar flow or with honey supers on.
- Never advise opening the brood nest when ambient temperature is `< 12°C` or during heavy rain/high winds (`>= 25 km/h`) due to brood-chill risk.
- Maintain harvest moisture safety (`< 18.5%` moisture / `>= 80%` capped comb) and flag `forage_dearth_risk` honestly from Sentinel-2 NDVI and weather VPD.

### 6.4 EN/SW Bilingual Mobile Formatting
- Supports `preferred_language` in `{'en', 'sw', 'auto'}` per channel binding and via conversational preference updates (`"switch language to swahili"`, `"Napendelea Kiswahili"`).
- Quick commands (`BRIEF`, `STATUS`, `STOP`, `START`, `1` / `Kweli`, `2` / `Sio Kweli`) and proactive alerts render concisely for mobile screens with channel-appropriate chunk limits (`1,500`–`4,000` chars).

---

## 7. Dashboard Integration (`WhatsAppHubView.tsx` & `cebaMessagingService.ts`)

1. **`src/services/cebaMessagingService.ts`**: Typed API client covering channels, OTP verification, unified messages, recipe presets/CRUD, persistent memories, agentic action logs, and manual proactive triggers, while preserving `src/services/whatsappService.ts` backward compatibility.
2. **`src/components/beeyield/WhatsAppHubView.tsx`**: Upgraded into the unified CEBA Messaging, Recipes & Memory Hub with:
   - **Setup & Channels**: Multi-channel selector (`WhatsApp`, `SMS`, `Telegram`, `iMessage`), address linking, OTP verification (with `dry_run` code indicator when unconfigured), quiet hours, and cadence toggles.
   - **CEBA AI Chat**: Interactive simulator across channels with quick agentic action chips (create task, add note, remember preference, create recipe), executed action badges, and `sensors_connected: false` grounding indicator.
   - **Recipes & Automations**: One-tap Poke-style preset cards, natural-language rule builder, pause/resume/delete controls, and a **"Run Proactive Check Now"** button.
   - **Memory & History**: Persistent memory CRUD + pinning, unified multi-channel delivery log filterable by channel/category, and an agentic action audit log.

---

## Section 6 — v2 Upgrades (Poke Kitchen Keys, Multimodal BeeVision Photo Triage, Bilingual Kiswahili Tools, Interactive Buttons & Timezone-Aware Outreach)

Migration file: `supabase/migrations/20261218050000_ceba_poke_v2_kitchen_keys_and_timezones.sql`

### 6.v2.1 Per-User Poke Kitchen Webhook Keys (`public.ceba_webhook_keys`)
- **Table & RLS**: `public.ceba_webhook_keys` stores SHA-256 `key_hash` (unique), `key_prefix`, `label`, `revoked`, `last_used_at`, and `created_at` with `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and a single InitPlan-wrapped `FOR ALL TO authenticated` policy (`ceba_webhook_keys_user_or_admin`). Zero `anon` policies and zero `WITH CHECK (true)`.
- **Endpoints (`api/_messaging_channels.py`)**:
  - `GET /api/v1/messaging/webhook-keys` — lists sanitized keys (`id`, `label`, `key_prefix`, `revoked`, `last_used_at`, `created_at`; never returns hashes or raw tokens).
  - `POST /api/v1/messaging/webhook-keys` — generates a single-display `ceba_wh_<token>` key, stores its SHA-256 digest, and returns `webhook_url` (`https://www.beeyield.com/api/v1/messaging/inbound/api-message`).
  - `DELETE /api/v1/messaging/webhook-keys/{key_id}` — revokes a key scoped strictly to `user_id`.
  - `POST /api/v1/messaging/inbound/api-message` — accepts `Authorization: Bearer ceba_wh_...` or `X-CEBA-Webhook-Key: ceba_wh_...` via constant-time SHA-256 lookup (returning `401` on unknown/revoked `ceba_wh_*` keys), alongside `CRON_SECRET` and user JWT auth.

### 6.v2.2 Multimodal BeeVision Photo Triage & Voice Notes
- **`analyze_inbound_bee_photo` (`api/_whatsapp_ceba.py`)**: Safely decodes base64 comb/hive images (<= 6 MB), optionally invokes `_detect_with_roboflow_serverless` when `ROBOFLOW_API_KEY` is configured, and calls `generate_beegpt_completion` with a BeeVision 6-Point Comb Triage prompt (`sensors_connected: False`).
- **WhatsApp Inbound Media (`POST /api/v1/whatsapp/webhook`)**: Supports `type="image"` (Graph API media fetch or direct `base64`/`data` payload) and `type="audio"` (clean EN/SW acknowledgement), persisting transcripts to `whatsapp_messages` and `ceba_messages`.
- **Dashboard Multimodal Simulator (`POST /api/v1/messaging/ceba-test`)**: Accepts optional `image_base64` (rejecting invalid or > 6 MB payloads with `400`) and `image_type`, returning BeeVision triage + optional `buttons` preview + `sensors_connected: False`.

### 6.v2.3 Bilingual EN/SW Agentic Tools (`log_harvest`, `query_hourly_report` & Kiswahili NL)
- **`SUPPORTED_AGENT_TOOLS` (9 tools)**: Adds `log_harvest` (validates `quantity_kg > 0` and optional `moisture_content_percent` in `10..30`, computes the **50/50 Ethical Harvest Rule** `left_for_bees_kg = quantity_kg`, inserts into `public.harvests` / `_MEM_HARVESTS`, and audits to `ceba_action_logs`) and `query_hourly_report` (reads real `user_hourly_hive_datapoints` / `hourlySummary` with zero fabricated IoT metrics and `sensors_connected: False`).
- **Kiswahili NL Triggers (`detect_and_execute_agent_turn` & `parse_natural_language_recipe`)**: Supports Kiswahili commands across all 9 tools (`andika ukaguzi`, `rekodi ukaguzi`, `andika mavuno`, `rekodi mavuno`, `ripoti ya saa`, `nikumbushe`, `ongeza kazi`, `kamilisha kazi`, `ongeza maelezo`, `andika kumbukumbu`, `kumbuka`, `hifadhi kumbukumbu`, `niarifu`, `tengeneza kanuni`, `badilisha lugha`) plus Swahili recipe rules (*"Kila asubuhi saa 6 nitumie ripoti"*, *"Niarifu upepo ukizidi 25 km/h"*, *"Niarifu joto likizidi 36C"*, *"Nikumbushe kazi za mizinga"*).

### 6.v2.4 Interactive Quick-Reply Buttons & Timezone-Aware Outreach
- **Interactive Buttons**: `send_whatsapp_interactive_buttons` (Meta Cloud `interactive.type="button"`, <= 3 buttons, titles <= 20 chars, Twilio numbered text fallback) and Telegram `inline_keyboard` + `callback_query` routing (`cmd_brief`, `cmd_status`, `cmd_confirm`, `cmd_false`, `cmd_help`, `cmd_inspect`), plus `HI` / `HELLO` / `HABARI` / `HELP` / `MENU` onboarding commands.
- **Timezone-Aware Scheduling (`resolve_local_hour`)**: `timezone` column (default `'Africa/Nairobi'`) added to `ceba_channel_bindings` and `whatsapp_user_settings`, validated on `PUT /api/v1/whatsapp/settings` and `PUT /api/v1/messaging/channels/{channel}`, and used in `run_proactive_outreach_for_user`, `run_proactive_outreach_batch`, and `cron_send_daily_briefings` for `schedule_hour` and `quiet_hours_start`/`quiet_hours_end`.
