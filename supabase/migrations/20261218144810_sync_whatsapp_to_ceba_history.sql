-- ============================================================================
-- Migration: Unified CEBA AI History Sync from WhatsApp (Webhook, Widget, Hub)
-- Date: 2026-12-18
--
-- Scope:
--   1. Upgrade `public.conversations` with `user_id`, `source`, `channel`, and
--      `metadata`, backfill `user_id` from UUID-shaped `device_id`, and add
--      composite indexes.
--   2. Upgrade `public.chat_messages` with `source_channel`,
--      `external_message_id`, and `metadata`, plus unique deduplication index.
--   3. Consolidate InitPlan-wrapped RLS policies & explicit role grants on
--      `public.conversations` and `public.chat_messages`.
--   4. Idempotently backfill historical non-verification WhatsApp turns from
--      `public.ceba_messages` and `public.whatsapp_messages` into 30-minute
--      session buckets in `public.conversations` + `public.chat_messages`.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Upgrade `public.conversations`
-- ============================================================================
ALTER TABLE IF EXISTS public.conversations
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'web',
  ADD COLUMN IF NOT EXISTS channel TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF to_regclass('public.conversations') IS NOT NULL THEN
    -- Ensure device_id is never NULL-blocking for server-created WhatsApp threads
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'conversations' AND column_name = 'device_id'
    ) THEN
      ALTER TABLE public.conversations ALTER COLUMN device_id SET DEFAULT '';
    END IF;

    -- Refresh source check constraint cleanly
    ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_source_check;
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_source_check
      CHECK (source IN ('web', 'whatsapp', 'sms', 'telegram', 'imessage'));

    -- Backfill user_id from UUID-formatted device_id when user exists in auth.users
    UPDATE public.conversations c
    SET user_id = c.device_id::uuid
    FROM auth.users u
    WHERE c.user_id IS NULL
      AND c.device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND u.id = c.device_id::uuid;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON public.conversations (user_id, updated_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_user_source_updated
  ON public.conversations (user_id, source, updated_at DESC)
  WHERE user_id IS NOT NULL;

-- ============================================================================
-- 2. Upgrade `public.chat_messages`
-- ============================================================================
ALTER TABLE IF EXISTS public.chat_messages
  ADD COLUMN IF NOT EXISTS source_channel TEXT,
  ADD COLUMN IF NOT EXISTS external_message_id TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF to_regclass('public.chat_messages') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'conversation_id'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created
      ON public.chat_messages (conversation_id, created_at ASC);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_messages_external_message_id
  ON public.chat_messages (external_message_id)
  WHERE external_message_id IS NOT NULL;

-- ============================================================================
-- 3. Consolidated InitPlan-Wrapped RLS & Grants
-- ============================================================================
DO $$
DECLARE
  pol RECORD;
  admin_pred TEXT;
  chat_preds TEXT[];
  has_conv_id BOOLEAN;
  has_session_id BOOLEAN;
  has_msg_uid BOOLEAN;
  msg_uid_type TEXT;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private' AND p.proname = 'is_admin'
  ) THEN
    admin_pred := '(SELECT private.is_admin())';
  ELSIF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'is_admin'
  ) THEN
    admin_pred := '(SELECT public.is_admin())';
  ELSE
    admin_pred := 'FALSE';
  END IF;

  IF to_regclass('public.conversations') IS NOT NULL THEN
    ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.conversations FROM PUBLIC, anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;
    GRANT ALL ON public.conversations TO service_role;

    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'conversations'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.conversations', pol.policyname);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY "conversations_owner_or_admin_all" ON public.conversations ' ||
      'FOR ALL TO authenticated ' ||
      'USING (user_id = (SELECT auth.uid()) OR (user_id IS NULL AND device_id = ((SELECT auth.uid())::text)) OR %s) ' ||
      'WITH CHECK (user_id = (SELECT auth.uid()) OR %s)',
      admin_pred, admin_pred
    );
  END IF;

  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.chat_messages FROM PUBLIC, anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_messages TO authenticated;
    GRANT ALL ON public.chat_messages TO service_role;

    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'chat_messages'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.chat_messages', pol.policyname);
    END LOOP;

    chat_preds := ARRAY[admin_pred];

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'conversation_id'
    ) INTO has_conv_id;

    IF has_conv_id AND to_regclass('public.conversations') IS NOT NULL THEN
      chat_preds := array_append(
        chat_preds,
        'EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = chat_messages.conversation_id AND (c.user_id = (SELECT auth.uid()) OR (c.user_id IS NULL AND c.device_id = ((SELECT auth.uid())::text))))'
      );
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'session_id'
    ) INTO has_session_id;

    IF has_session_id AND to_regclass('public.chat_sessions') IS NOT NULL THEN
      chat_preds := array_append(
        chat_preds,
        'EXISTS (SELECT 1 FROM public.chat_sessions s WHERE s.id = chat_messages.session_id AND s.user_id = (SELECT auth.uid()))'
      );
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'user_id'
    ) INTO has_msg_uid;

    IF has_msg_uid THEN
      SELECT data_type INTO msg_uid_type
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'user_id';

      IF msg_uid_type = 'uuid' THEN
        chat_preds := array_append(chat_preds, 'user_id = (SELECT auth.uid())');
      ELSE
        chat_preds := array_append(chat_preds, 'user_id::text = ((SELECT auth.uid())::text)');
      END IF;
    END IF;

    EXECUTE format(
      'CREATE POLICY "chat_messages_owner_or_admin_all" ON public.chat_messages ' ||
      'FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
      array_to_string(chat_preds, ' OR '),
      array_to_string(chat_preds, ' OR ')
    );
  END IF;
END $$;

-- ============================================================================
-- 4. Idempotent Backfill of Existing WhatsApp History into 30-Min Sessions
-- ============================================================================
DO $$
DECLARE
  rec RECORD;
  cur_user UUID := NULL;
  cur_conv UUID := NULL;
  cur_last_ts TIMESTAMPTZ := NULL;
  cur_title TEXT := NULL;
  cur_msg_count INTEGER := 0;
  msg_role TEXT;
  clean_body TEXT;
  title_candidate TEXT;
  ext_id TEXT;
BEGIN
  IF to_regclass('public.conversations') IS NULL
     OR to_regclass('public.chat_messages') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'conversation_id'
     ) THEN
    RETURN;
  END IF;

  -- Build unified chronological stream from ceba_messages (channel='whatsapp')
  -- and any whatsapp_messages not already mirrored in ceba_messages.
  FOR rec IN
    WITH combined AS (
      SELECT
        cm.id::text AS src_id,
        cm.user_id,
        cm.direction,
        cm.category,
        cm.body,
        cm.media_type,
        cm.provider_message_id,
        cm.created_at,
        1 AS src_prio
      FROM public.ceba_messages cm
      WHERE cm.channel = 'whatsapp'
        AND cm.category <> 'verification'
        AND length(trim(COALESCE(cm.body, ''))) > 0

      UNION ALL

      SELECT
        wm.id::text AS src_id,
        wm.user_id,
        wm.direction,
        wm.category,
        wm.body,
        COALESCE(wm.metadata ->> 'media_type', 'text') AS media_type,
        wm.provider_message_id,
        wm.created_at,
        2 AS src_prio
      FROM public.whatsapp_messages wm
      WHERE wm.category <> 'verification'
        AND length(trim(COALESCE(wm.body, ''))) > 0
        AND NOT EXISTS (
          SELECT 1
          FROM public.ceba_messages cm2
          WHERE cm2.user_id = wm.user_id
            AND cm2.channel = 'whatsapp'
            AND (
              (wm.provider_message_id IS NOT NULL AND cm2.provider_message_id = wm.provider_message_id)
              OR (
                cm2.direction = wm.direction
                AND cm2.body = wm.body
                AND ABS(EXTRACT(EPOCH FROM (cm2.created_at - wm.created_at))) < 5
              )
            )
        )
    )
    SELECT *
    FROM combined
    ORDER BY user_id, created_at ASC, src_prio ASC
  LOOP
    ext_id := 'wa_backfill:' || rec.src_id;

    -- Skip if already backfilled or synced with this external_message_id
    IF EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.external_message_id = ext_id
    ) THEN
      CONTINUE;
    END IF;

    clean_body := BTRIM(rec.body);
    msg_role := CASE WHEN rec.direction = 'inbound' THEN 'user' ELSE 'assistant' END;

    IF cur_user IS DISTINCT FROM rec.user_id
       OR cur_conv IS NULL
       OR cur_last_ts IS NULL
       OR rec.created_at - cur_last_ts > INTERVAL '30 minutes' THEN
      cur_user := rec.user_id;
      cur_conv := gen_random_uuid();
      cur_msg_count := 0;

      IF msg_role = 'user' THEN
        title_candidate := LEFT(REGEXP_REPLACE(clean_body, '\s+', ' ', 'g'), 55);
      ELSE
        title_candidate := 'WhatsApp ' || INITCAP(REPLACE(COALESCE(rec.category, 'chat'), '_', ' '));
      END IF;
      IF LENGTH(title_candidate) = 0 THEN
        title_candidate := 'WhatsApp CEBA Chat';
      END IF;
      cur_title := title_candidate;

      INSERT INTO public.conversations (
        id,
        user_id,
        device_id,
        title,
        source,
        channel,
        metadata,
        created_at,
        updated_at
      )
      VALUES (
        cur_conv,
        rec.user_id,
        rec.user_id::text,
        cur_title,
        'whatsapp',
        'whatsapp',
        jsonb_build_object(
          'source', 'whatsapp',
          'channel', 'whatsapp',
          'category', COALESCE(rec.category, 'ceba_chat'),
          'media_type', COALESCE(rec.media_type, 'text'),
          'latest_prompt', CASE WHEN msg_role = 'user' THEN LEFT(clean_body, 140) ELSE NULL END,
          'message_count', 0
        ),
        rec.created_at,
        rec.created_at
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;

    INSERT INTO public.chat_messages (
      id,
      conversation_id,
      role,
      content,
      source_channel,
      external_message_id,
      metadata,
      created_at
    )
    VALUES (
      gen_random_uuid(),
      cur_conv,
      msg_role,
      clean_body,
      'whatsapp',
      ext_id,
      jsonb_build_object(
        'source', 'whatsapp',
        'category', COALESCE(rec.category, 'ceba_chat'),
        'media_type', COALESCE(rec.media_type, 'text')
      ),
      rec.created_at
    )
    ON CONFLICT DO NOTHING;

    cur_msg_count := cur_msg_count + 1;
    cur_last_ts := rec.created_at;

    UPDATE public.conversations
    SET
      updated_at = GREATEST(updated_at, rec.created_at),
      title = CASE
        WHEN msg_role = 'user'
          AND LOWER(BTRIM(title)) IN (
            'hi', 'hello', 'hey', 'habari', 'jambo', 'mambo', 'help', 'msaada',
            'menu', 'commands', 'status', 'hali', 'brief', 'muhtasari', 'ripoti',
            'whatsapp chat', 'new chat', 'whatsapp daily briefing', 'whatsapp ceba chat'
          )
          AND LENGTH(clean_body) > 6
          AND LOWER(BTRIM(clean_body)) NOT IN (
            'hi', 'hello', 'hey', 'habari', 'jambo', 'mambo', 'help', 'msaada',
            'menu', 'commands', 'status', 'hali', 'brief', 'muhtasari', 'ripoti'
          )
        THEN LEFT(REGEXP_REPLACE(clean_body, '\s+', ' ', 'g'), 55)
        ELSE title
      END,
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'source', 'whatsapp',
        'channel', 'whatsapp',
        'message_count', cur_msg_count
      ) || CASE
        WHEN msg_role = 'user' THEN jsonb_build_object('latest_prompt', LEFT(clean_body, 140))
        ELSE '{}'::jsonb
      END
    WHERE id = cur_conv;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
