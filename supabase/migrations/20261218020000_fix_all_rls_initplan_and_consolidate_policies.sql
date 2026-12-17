-- ============================================================================
-- Migration: Comprehensive RLS InitPlan (0003) & Multiple Permissive Policies
--            (0006) Fix + Close Legacy Public/Allow-All Leaks
-- Date: 2026-12-18
--
-- Resolves:
--   1. `auth_rls_initplan`: Replaces every bare `auth.uid()`, `auth.jwt()`,
--      `auth.role()`, and `current_setting()` with `(SELECT ...)` InitPlans so
--      PostgreSQL evaluates auth context once per query instead of per row.
--   2. `multiple_permissive_policies`: Consolidates overlapping `"Admin full
--      access"`, `"Users manage own data"`, `*_select_own`, `*_strict_owner_only`,
--      `"Allow all access..."`, and duplicate public policies down to AT MOST ONE
--      permissive policy per role & action.
--   3. Security hardening: Drops dangerous anonymous/public-all policies such as
--      `"Allow all access to alert events"`, `"Allow all access to chat messages"`,
--      `"Allow all access to forecast snapshots"`, `"Allow all access to
--      conversations"`, `public_select_billing_ledger`, `public_insert_billing_ledger`,
--      and aligns `public.is_admin()` with `public.is_sole_verified_admin()`.
--   4. Indexing: Adds missing B-tree indexes on RLS ownership columns.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Harden & Optimize Reusable Security / RLS Helper Functions
--    (`SET search_path = ''` + `(SELECT auth.*())` InitPlan wrappers)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_sole_verified_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    LOWER(TRIM(COALESCE((SELECT auth.jwt()) ->> 'email', ''))) = 'timothynduva349@gmail.com'
    AND (
      COALESCE(((SELECT auth.jwt()) -> 'user_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
      OR EXISTS (
        SELECT 1
        FROM auth.users u
        WHERE u.id = (SELECT auth.uid())
          AND LOWER(TRIM(COALESCE(u.email, ''))) = 'timothynduva349@gmail.com'
          AND u.email_confirmed_at IS NOT NULL
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT public.is_sole_verified_admin());
$$;

REVOKE ALL ON FUNCTION public.is_sole_verified_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_sole_verified_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_active_shop_access(
  target_shop_id uuid,
  allowed_roles text[] DEFAULT ARRAY['owner', 'manager']
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shop_memberships sm
    JOIN public.shops s ON s.id = sm.shop_id
    WHERE sm.user_id = (SELECT auth.uid())
      AND sm.shop_id = target_shop_id
      AND sm.status = 'active'
      AND s.status = 'active'
      AND sm.role = ANY (allowed_roles)
  );
$$;

REVOKE ALL ON FUNCTION public.has_active_shop_access(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_active_shop_access(uuid, text[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.drop_all_table_policies(target_table text)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = target_table
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, target_table);
    END LOOP;
END;
$$;


-- ============================================================================
-- 2. Standard User-Owned Tables -> ONE `FOR ALL TO authenticated` Policy Each
--    Zero `anon` policies, zero duplicate permissive policies, indexed owner cols
-- ============================================================================

DO $$
DECLARE
    tbl text;
    owner_col text;
    col_type text;
    owner_expr text;
    has_hive_id boolean;
    has_idx boolean;
    user_tables text[] := ARRAY[
        'account_registry',
        'acoustic_ground_truth_labels',
        'acoustic_inferences',
        'acoustic_readings',
        'active_learning_samples',
        'activity_logs',
        'addresses',
        'ai_inference_events',
        'alert_events',
        'alert_rules',
        'api_keys',
        'api_requests',
        'api_usage_logs',
        'apiaries',
        'automation_logs',
        'billing_ledger',
        'calculator_logs',
        'cart_items',
        'ceba_training_datapoints',
        'chat_sessions',
        'client_hives',
        'conversations',
        'copilot_analysis_logs',
        'device_measurements',
        'export_audit_logs',
        'farmers',
        'forage_zones',
        'forecast_snapshots',
        'framesense_inspections',
        'fusion_decisions',
        'generated_documents',
        'geofences',
        'harvests',
        'health_audit_logs',
        'hive_air_disease_alerts',
        'hive_persistence_state',
        'hives',
        'infrastructure_registry',
        'inspections',
        'integration_audit_logs',
        'integration_settings',
        'notifications',
        'orders',
        'paired_usb_devices',
        'payment_methods',
        'payment_transactions',
        'pollination_activity_logs',
        'pollination_certificates',
        'pollination_deployments',
        'pollination_epu_audits',
        'pollination_sla_swaps',
        'pollination_yield_proofs',
        'satellite_indices',
        'sensor_readings',
        'sms_alert_dispatches',
        'sound_analyses',
        'subscriptions',
        'support_tickets',
        'tasks',
        'telemetry_gateways',
        'transactions',
        'user_daily_reports',
        'user_hourly_hive_datapoints',
        'varroa_readings',
        'varroa_treatments',
        'vision_ground_truth',
        'wallet_transactions',
        'wallets',
        'weather_history',
        'wishlists',
        'yield_predictions'
    ];
BEGIN
    FOREACH tbl IN ARRAY user_tables LOOP
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
        ) THEN
            CONTINUE;
        END IF;

        PERFORM public.drop_all_table_policies(tbl);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

        -- Detect ownership column (prefer user_id, then owner_id, then beekeeper_id)
        SELECT c.column_name, c.data_type
        INTO owner_col, col_type
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = tbl
          AND c.column_name IN ('user_id', 'owner_id', 'beekeeper_id')
        ORDER BY CASE c.column_name WHEN 'user_id' THEN 1 WHEN 'owner_id' THEN 2 ELSE 3 END
        LIMIT 1;

        IF owner_col IS NOT NULL THEN
            IF col_type = 'uuid' THEN
                owner_expr := format('%I = (SELECT auth.uid())', owner_col);
            ELSE
                owner_expr := format('%I::text = ((SELECT auth.uid())::text)', owner_col);
            END IF;

            -- Ensure an index exists with owner_col as its leading column for fast RLS scans
            SELECT EXISTS (
                SELECT 1
                FROM pg_index ix
                JOIN pg_class t ON t.oid = ix.indrelid
                JOIN pg_namespace ns ON ns.oid = t.relnamespace
                JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ix.indkey[0]
                WHERE ns.nspname = 'public'
                  AND t.relname = tbl
                  AND a.attname = owner_col
            ) INTO has_idx;

            IF NOT has_idx THEN
                EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (%I);', 'idx_' || tbl || '_' || owner_col, tbl, owner_col);
            END IF;

            -- Special case for orders: allow guest insert only when user_id IS NULL or own user_id,
            -- without any duplicate permissive policies for authenticated.
            IF tbl = 'orders' THEN
                EXECUTE format(
                    'CREATE POLICY %I ON public.orders FOR SELECT TO authenticated USING (%s OR (SELECT public.is_sole_verified_admin()));',
                    'orders_select_own_or_admin', owner_expr
                );
                EXECUTE format(
                    'CREATE POLICY %I ON public.orders FOR INSERT TO anon WITH CHECK (user_id IS NULL);',
                    'orders_anon_insert'
                );
                EXECUTE format(
                    'CREATE POLICY %I ON public.orders FOR INSERT TO authenticated WITH CHECK (user_id IS NULL OR %s OR (SELECT public.is_sole_verified_admin()));',
                    'orders_auth_insert', owner_expr
                );
                EXECUTE format(
                    'CREATE POLICY %I ON public.orders FOR UPDATE TO authenticated USING (%s OR (SELECT public.is_sole_verified_admin())) WITH CHECK (%s OR (SELECT public.is_sole_verified_admin()));',
                    'orders_update_own_or_admin', owner_expr, owner_expr
                );
                EXECUTE format(
                    'CREATE POLICY %I ON public.orders FOR DELETE TO authenticated USING (%s OR (SELECT public.is_sole_verified_admin()));',
                    'orders_delete_own_or_admin', owner_expr
                );
            ELSE
                EXECUTE format(
                    'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (%s OR (SELECT public.is_sole_verified_admin())) WITH CHECK (%s OR (SELECT public.is_sole_verified_admin()));',
                    tbl || '_owner_or_admin_all', tbl, owner_expr, owner_expr
                );
            END IF;
        ELSE
            -- Table exists without a user_id/owner_id column (e.g. legacy hive-linked alert/forecast tables)
            SELECT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'hive_id'
            ) INTO has_hive_id;

            IF has_hive_id AND EXISTS (
                SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'hives'
            ) THEN
                EXECUTE format(
                    'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.hives h WHERE h.id::text = %I.hive_id::text AND h.user_id = (SELECT auth.uid())) OR (SELECT public.is_sole_verified_admin())) WITH CHECK (EXISTS (SELECT 1 FROM public.hives h WHERE h.id::text = %I.hive_id::text AND h.user_id = (SELECT auth.uid())) OR (SELECT public.is_sole_verified_admin()));',
                    tbl || '_hive_owner_or_admin_all', tbl, tbl, tbl
                );
            ELSE
                EXECUTE format(
                    'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_sole_verified_admin())) WITH CHECK ((SELECT public.is_sole_verified_admin()));',
                    tbl || '_admin_only_all', tbl
                );
            END IF;
        END IF;
    END LOOP;
END $$;


-- ============================================================================
-- 3. Relational Child, Admin, Profile & Multi-Tenant Tables
-- ============================================================================

-- 3.1 admin_users (sole verified admin only)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'admin_users') THEN
        PERFORM public.drop_all_table_policies('admin_users');
        ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
        CREATE POLICY "admin_users_sole_admin_all" ON public.admin_users
            FOR ALL TO authenticated
            USING ((SELECT public.is_sole_verified_admin()))
            WITH CHECK ((SELECT public.is_sole_verified_admin()));
    END IF;
END $$;

-- 3.2 security_audit_logs (sole verified admin read only; service_role bypasses RLS)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'security_audit_logs') THEN
        PERFORM public.drop_all_table_policies('security_audit_logs');
        ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
        CREATE POLICY "security_audit_admin_read" ON public.security_audit_logs
            FOR SELECT TO authenticated
            USING ((SELECT public.is_sole_verified_admin()));
    END IF;
END $$;

-- 3.3 chat_messages (replaces dangerous "Allow all access to chat messages" + duplicate policies)
DO $$
DECLARE
    predicates text[] := ARRAY['(SELECT public.is_sole_verified_admin())'];
    uid_type text;
    has_conv_id boolean;
    has_sess_id boolean;
    combined_pred text;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'chat_messages') THEN
        PERFORM public.drop_all_table_policies('chat_messages');
        ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

        SELECT data_type INTO uid_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'user_id';

        IF uid_type = 'uuid' THEN
            predicates := array_append(predicates, 'user_id = (SELECT auth.uid())');
        ELSIF uid_type IS NOT NULL THEN
            predicates := array_append(predicates, 'user_id::text = ((SELECT auth.uid())::text)');
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'conversation_id'
        ) INTO has_conv_id;

        IF has_conv_id AND EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'conversations' AND column_name = 'user_id'
        ) THEN
            predicates := array_append(
                predicates,
                'EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = chat_messages.conversation_id AND c.user_id = (SELECT auth.uid()))'
            );
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'session_id'
        ) INTO has_sess_id;

        IF has_sess_id AND EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'chat_sessions' AND column_name = 'user_id'
        ) THEN
            predicates := array_append(
                predicates,
                'EXISTS (SELECT 1 FROM public.chat_sessions s WHERE s.id = chat_messages.session_id AND s.user_id = (SELECT auth.uid()))'
            );
        END IF;

        combined_pred := array_to_string(predicates, ' OR ');
        EXECUTE format(
            'CREATE POLICY "chat_messages_owner_or_admin_all" ON public.chat_messages FOR ALL TO authenticated USING (%s) WITH CHECK (%s);',
            combined_pred, combined_pred
        );
    END IF;
END $$;

-- 3.4 request_comments (owner via user_id or parent support_tickets/pollination_requests or admin)
DO $$
DECLARE
    predicates text[] := ARRAY['(SELECT public.is_sole_verified_admin())'];
    uid_type text;
    has_req_id boolean;
    has_ticket_id boolean;
    combined_pred text;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'request_comments') THEN
        PERFORM public.drop_all_table_policies('request_comments');
        ALTER TABLE public.request_comments ENABLE ROW LEVEL SECURITY;

        SELECT data_type INTO uid_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'request_comments' AND column_name = 'user_id';

        IF uid_type = 'uuid' THEN
            predicates := array_append(predicates, 'user_id = (SELECT auth.uid())');
        ELSIF uid_type IS NOT NULL THEN
            predicates := array_append(predicates, 'user_id::text = ((SELECT auth.uid())::text)');
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'request_comments' AND column_name = 'request_id'
        ) INTO has_req_id;

        IF has_req_id AND EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'support_tickets' AND column_name = 'user_id'
        ) THEN
            predicates := array_append(
                predicates,
                'EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = request_comments.request_id AND t.user_id = (SELECT auth.uid()))'
            );
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'request_comments' AND column_name = 'ticket_id'
        ) INTO has_ticket_id;

        IF has_ticket_id AND EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'support_tickets' AND column_name = 'user_id'
        ) THEN
            predicates := array_append(
                predicates,
                'EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = request_comments.ticket_id AND t.user_id = (SELECT auth.uid()))'
            );
        END IF;

        combined_pred := array_to_string(predicates, ' OR ');
        EXECUTE format(
            'CREATE POLICY "request_comments_owner_or_admin_all" ON public.request_comments FOR ALL TO authenticated USING (%s) WITH CHECK (%s);',
            combined_pred, combined_pred
        );
    END IF;
END $$;

-- 3.5 shops & shop_memberships (Fix auth_rls_initplan on auth.uid())
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'shops') THEN
        PERFORM public.drop_all_table_policies('shops');
        ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "shops_member_select" ON public.shops
            FOR SELECT TO authenticated
            USING (
                (SELECT public.is_sole_verified_admin())
                OR owner_user_id = (SELECT auth.uid())
                OR EXISTS (
                    SELECT 1 FROM public.shop_memberships sm
                    WHERE sm.shop_id = public.shops.id
                      AND sm.user_id = (SELECT auth.uid())
                      AND sm.status = 'active'
                )
            );

        CREATE POLICY "shops_owner_update" ON public.shops
            FOR UPDATE TO authenticated
            USING ((SELECT public.is_sole_verified_admin()) OR (SELECT public.has_active_shop_access(id, ARRAY['owner'])))
            WITH CHECK ((SELECT public.is_sole_verified_admin()) OR (SELECT public.has_active_shop_access(id, ARRAY['owner'])));

        CREATE POLICY "shops_admin_insert" ON public.shops
            FOR INSERT TO authenticated
            WITH CHECK ((SELECT public.is_sole_verified_admin()));

        CREATE POLICY "shops_admin_delete" ON public.shops
            FOR DELETE TO authenticated
            USING ((SELECT public.is_sole_verified_admin()));
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'shop_memberships') THEN
        PERFORM public.drop_all_table_policies('shop_memberships');
        ALTER TABLE public.shop_memberships ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "shop_memberships_self_or_admin_select" ON public.shop_memberships
            FOR SELECT TO authenticated
            USING ((SELECT public.is_sole_verified_admin()) OR user_id = (SELECT auth.uid()));

        CREATE POLICY "shop_memberships_admin_insert" ON public.shop_memberships
            FOR INSERT TO authenticated
            WITH CHECK ((SELECT public.is_sole_verified_admin()));

        CREATE POLICY "shop_memberships_admin_update" ON public.shop_memberships
            FOR UPDATE TO authenticated
            USING ((SELECT public.is_sole_verified_admin()))
            WITH CHECK ((SELECT public.is_sole_verified_admin()));

        CREATE POLICY "shop_memberships_admin_delete" ON public.shop_memberships
            FOR DELETE TO authenticated
            USING ((SELECT public.is_sole_verified_admin()));
    END IF;
END $$;

-- 3.6 order_tracking & order_items (1 policy per action, no anon leak on tracking)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'order_tracking') THEN
        PERFORM public.drop_all_table_policies('order_tracking');
        ALTER TABLE public.order_tracking ENABLE ROW LEVEL SECURITY;

        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'order_tracking' AND column_name = 'user_id') THEN
            CREATE POLICY "order_tracking_owner_or_admin_select" ON public.order_tracking
                FOR SELECT TO authenticated
                USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()));
        ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'order_tracking' AND column_name = 'order_id') THEN
            CREATE POLICY "order_tracking_owner_or_admin_select" ON public.order_tracking
                FOR SELECT TO authenticated
                USING (
                    (SELECT public.is_sole_verified_admin())
                    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_tracking.order_id AND o.user_id = (SELECT auth.uid()))
                );
        ELSE
            CREATE POLICY "order_tracking_admin_select" ON public.order_tracking
                FOR SELECT TO authenticated
                USING ((SELECT public.is_sole_verified_admin()));
        END IF;

        CREATE POLICY "order_tracking_admin_insert" ON public.order_tracking
            FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_sole_verified_admin()));
        CREATE POLICY "order_tracking_admin_update" ON public.order_tracking
            FOR UPDATE TO authenticated USING ((SELECT public.is_sole_verified_admin())) WITH CHECK ((SELECT public.is_sole_verified_admin()));
        CREATE POLICY "order_tracking_admin_delete" ON public.order_tracking
            FOR DELETE TO authenticated USING ((SELECT public.is_sole_verified_admin()));
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'order_items') THEN
        PERFORM public.drop_all_table_policies('order_items');
        ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "order_items_owner_or_admin_select" ON public.order_items
            FOR SELECT TO authenticated
            USING (
                (SELECT public.is_sole_verified_admin())
                OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id = (SELECT auth.uid()))
            );
        CREATE POLICY "order_items_anon_insert" ON public.order_items
            FOR INSERT TO anon
            WITH CHECK (
                EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id IS NULL)
            );
        CREATE POLICY "order_items_auth_insert" ON public.order_items
            FOR INSERT TO authenticated
            WITH CHECK (
                (SELECT public.is_sole_verified_admin())
                OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND (o.user_id IS NULL OR o.user_id = (SELECT auth.uid())))
            );
        CREATE POLICY "order_items_admin_update" ON public.order_items
            FOR UPDATE TO authenticated USING ((SELECT public.is_sole_verified_admin())) WITH CHECK ((SELECT public.is_sole_verified_admin()));
        CREATE POLICY "order_items_admin_delete" ON public.order_items
            FOR DELETE TO authenticated USING ((SELECT public.is_sole_verified_admin()));
    END IF;
END $$;

-- 3.7 orchards & pollination_contracts (multi-party authenticated access, zero duplicates)
DO $$
DECLARE
    tbl text;
    party_preds text[];
    col_rec RECORD;
    select_expr text;
    write_col text;
    write_expr text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['orchards', 'pollination_contracts'] LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
            CONTINUE;
        END IF;

        PERFORM public.drop_all_table_policies(tbl);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

        party_preds := ARRAY['(SELECT public.is_sole_verified_admin())'];
        write_col := NULL;

        FOR col_rec IN
            SELECT column_name, data_type
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = tbl
              AND column_name IN ('user_id', 'owner_id', 'grower_id', 'beekeeper_id', 'farmer_id')
            ORDER BY CASE column_name
                WHEN 'user_id' THEN 1
                WHEN 'owner_id' THEN 2
                WHEN 'grower_id' THEN 3
                WHEN 'beekeeper_id' THEN 4
                ELSE 5
            END
        LOOP
            IF col_rec.data_type = 'uuid' THEN
                party_preds := array_append(party_preds, format('%I = (SELECT auth.uid())', col_rec.column_name));
            ELSE
                party_preds := array_append(party_preds, format('%I::text = ((SELECT auth.uid())::text)', col_rec.column_name));
            END IF;
            IF write_col IS NULL THEN
                write_col := col_rec.column_name;
                write_expr := party_preds[array_upper(party_preds, 1)];
            END IF;
        END LOOP;

        select_expr := array_to_string(party_preds, ' OR ');
        IF write_expr IS NULL THEN
            write_expr := '(SELECT public.is_sole_verified_admin())';
        ELSE
            write_expr := write_expr || ' OR (SELECT public.is_sole_verified_admin())';
        END IF;

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s);',
            tbl || '_party_or_admin_select', tbl, select_expr
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s);',
            tbl || '_owner_or_admin_insert', tbl, write_expr
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s);',
            tbl || '_party_or_admin_update', tbl, select_expr, select_expr
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s);',
            tbl || '_owner_or_admin_delete', tbl, write_expr
        );
    END LOOP;
END $$;

-- 3.8 profiles (single SELECT, single INSERT, single UPDATE for owner or sole admin)
DO $$
DECLARE
    uid_col text;
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
        SELECT column_name INTO uid_col
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name IN ('id', 'user_id')
        ORDER BY CASE column_name WHEN 'id' THEN 1 ELSE 2 END
        LIMIT 1;

        IF uid_col IS NOT NULL THEN
            PERFORM public.drop_all_table_policies('profiles');
            ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

            EXECUTE format(
                'CREATE POLICY "profiles_self_or_admin_select" ON public.profiles FOR SELECT TO authenticated USING (%I = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()));',
                uid_col
            );
            EXECUTE format(
                'CREATE POLICY "profiles_self_or_admin_insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (%I = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()));',
                uid_col
            );
            EXECUTE format(
                'CREATE POLICY "profiles_self_or_admin_update" ON public.profiles FOR UPDATE TO authenticated USING (%I = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin())) WITH CHECK (%I = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()));',
                uid_col, uid_col
            );
            CREATE POLICY "profiles_admin_delete" ON public.profiles
                FOR DELETE TO authenticated USING ((SELECT public.is_sole_verified_admin()));
        END IF;
    END IF;
END $$;


-- ============================================================================
-- 4. Public Read-Only Content & Public Submission Tables
--    Never use `FOR ALL` alongside a public `SELECT` or `INSERT` policy!
-- ============================================================================

-- 4.1 Public Catalog & Reference Tables (1 public SELECT + admin write per action)
DO $$
DECLARE
    tbl text;
    has_author_id boolean;
    write_expr text;
    public_read_tables text[] := ARRAY[
        'agro_meteo_readings',
        'batches',
        'bee_disease_references',
        'bee_species_references',
        'blog_chapters',
        'blog_cta_blocks',
        'blog_posts',
        'company_milestones',
        'company_stats',
        'crops_pollinated',
        'esg_metrics',
        'esg_pillars',
        'faqs',
        'flower_sources',
        'impact_stories',
        'job_listings',
        'job_positions',
        'label_templates',
        'learning_lessons',
        'learning_modules',
        'media_items',
        'partners',
        'pollination_packages',
        'pollination_services',
        'product_variants',
        'products',
        'seo_metadata',
        'team_members'
    ];
BEGIN
    FOREACH tbl IN ARRAY public_read_tables LOOP
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
        ) THEN
            CONTINUE;
        END IF;

        PERFORM public.drop_all_table_policies(tbl);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true);',
            tbl || '_public_select', tbl
        );

        SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'author_id' AND data_type = 'uuid'
        ) INTO has_author_id;

        IF has_author_id THEN
            write_expr := 'author_id = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin())';
        ELSE
            write_expr := '(SELECT public.is_sole_verified_admin())';
        END IF;

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s);',
            tbl || '_admin_insert', tbl, write_expr
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s);',
            tbl || '_admin_update', tbl, write_expr, write_expr
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s);',
            tbl || '_admin_delete', tbl, write_expr
        );
    END LOOP;
END $$;

-- 4.2 Public Submission / Intake Tables (1 public INSERT + owner/admin SELECT + admin UPDATE/DELETE)
DO $$
DECLARE
    tbl text;
    has_uid boolean;
    uid_type text;
    select_expr text;
    public_intake_tables text[] := ARRAY[
        'contact_messages',
        'contact_submissions',
        'donations',
        'job_applications',
        'newsletter_subscribers',
        'newsletter_subscriptions',
        'pollination_requests'
    ];
BEGIN
    FOREACH tbl IN ARRAY public_intake_tables LOOP
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
        ) THEN
            CONTINUE;
        END IF;

        PERFORM public.drop_all_table_policies(tbl);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (true);',
            tbl || '_public_insert', tbl
        );

        SELECT data_type INTO uid_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id';
        has_uid := uid_type IS NOT NULL;

        IF has_uid AND uid_type = 'uuid' THEN
            select_expr := 'user_id = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin())';
        ELSIF has_uid THEN
            select_expr := 'user_id::text = ((SELECT auth.uid())::text) OR (SELECT public.is_sole_verified_admin())';
        ELSE
            select_expr := '(SELECT public.is_sole_verified_admin())';
        END IF;

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s);',
            tbl || '_admin_or_owner_select', tbl, select_expr
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.is_sole_verified_admin())) WITH CHECK ((SELECT public.is_sole_verified_admin()));',
            tbl || '_admin_update', tbl
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.is_sole_verified_admin()));',
            tbl || '_admin_delete', tbl
        );
    END LOOP;
END $$;

-- 4.3 product_reviews & tracing_history (public read, separate write)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'product_reviews') THEN
        PERFORM public.drop_all_table_policies('product_reviews');
        ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "product_reviews_public_select" ON public.product_reviews
            FOR SELECT TO anon, authenticated USING (true);
        CREATE POLICY "product_reviews_auth_insert" ON public.product_reviews
            FOR INSERT TO authenticated
            WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()));
        CREATE POLICY "product_reviews_owner_update" ON public.product_reviews
            FOR UPDATE TO authenticated
            USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()))
            WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()));
        CREATE POLICY "product_reviews_owner_delete" ON public.product_reviews
            FOR DELETE TO authenticated
            USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_sole_verified_admin()));
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tracing_history') THEN
        PERFORM public.drop_all_table_policies('tracing_history');
        ALTER TABLE public.tracing_history ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "tracing_history_public_select" ON public.tracing_history
            FOR SELECT TO anon, authenticated USING (true);
        CREATE POLICY "tracing_history_public_insert" ON public.tracing_history
            FOR INSERT TO anon, authenticated WITH CHECK (true);
        CREATE POLICY "tracing_history_admin_update" ON public.tracing_history
            FOR UPDATE TO authenticated
            USING ((SELECT public.is_sole_verified_admin())) WITH CHECK ((SELECT public.is_sole_verified_admin()));
        CREATE POLICY "tracing_history_admin_delete" ON public.tracing_history
            FOR DELETE TO authenticated USING ((SELECT public.is_sole_verified_admin()));
    END IF;
END $$;


-- ============================================================================
-- 5. Universal Catch-All Sweep over `pg_policies`
--    Catches ANY remaining table in `public` that still has:
--      (a) redundant legacy "Admin full access%" / "Allow all access%" alongside
--          real policies on the same table, OR
--      (b) bare `auth.uid()` / `auth.jwt()` / `auth.role()` / `current_setting()`
--          not yet wrapped in `(SELECT ...)` InitPlans.
-- ============================================================================

DO $$
DECLARE
    pol RECORD;
    masked_q text;
    masked_wc text;
    needs_rewrite boolean;
    new_q text;
    new_wc text;
    roles_sql text;
    perm_sql text;
    stmt text;
BEGIN
    -- (a) Remove leftover legacy redundant "Admin full access%" / "Allow all access%"
    --     on tables that also have at least one non-legacy policy.
    FOR pol IN
        SELECT p.tablename, p.policyname
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND (
              p.policyname ILIKE 'Admin full access%'
              OR p.policyname ILIKE 'Allow all access%'
          )
          AND EXISTS (
              SELECT 1 FROM pg_policies p2
              WHERE p2.schemaname = 'public'
                AND p2.tablename = p.tablename
                AND p2.policyname <> p.policyname
          )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, pol.tablename);
    END LOOP;

    -- (b) Auto-wrap any remaining bare auth.<fn>() or current_setting(...) calls
    FOR pol IN
        SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
        FROM pg_policies
        WHERE schemaname = 'public'
    LOOP
        masked_q := COALESCE(pol.qual, '');
        masked_wc := COALESCE(pol.with_check, '');

        -- Temporarily mask already-wrapped "( SELECT auth.xxx() [AS alias] )" forms
        masked_q := regexp_replace(masked_q, '\(\s*select\s+auth\.uid\s*\(\s*\)(?:\s+as\s+\w+)?\s*\)', '__W_UID__', 'gi');
        masked_q := regexp_replace(masked_q, '\(\s*select\s+auth\.jwt\s*\(\s*\)(?:\s+as\s+\w+)?\s*\)', '__W_JWT__', 'gi');
        masked_q := regexp_replace(masked_q, '\(\s*select\s+auth\.role\s*\(\s*\)(?:\s+as\s+\w+)?\s*\)', '__W_ROLE__', 'gi');
        masked_q := regexp_replace(masked_q, '\(\s*select\s+current_setting\s*\([^)]*\)(?:\s+as\s+\w+)?\s*\)', '__W_CS__', 'gi');

        masked_wc := regexp_replace(masked_wc, '\(\s*select\s+auth\.uid\s*\(\s*\)(?:\s+as\s+\w+)?\s*\)', '__W_UID__', 'gi');
        masked_wc := regexp_replace(masked_wc, '\(\s*select\s+auth\.jwt\s*\(\s*\)(?:\s+as\s+\w+)?\s*\)', '__W_JWT__', 'gi');
        masked_wc := regexp_replace(masked_wc, '\(\s*select\s+auth\.role\s*\(\s*\)(?:\s+as\s+\w+)?\s*\)', '__W_ROLE__', 'gi');
        masked_wc := regexp_replace(masked_wc, '\(\s*select\s+current_setting\s*\([^)]*\)(?:\s+as\s+\w+)?\s*\)', '__W_CS__', 'gi');

        needs_rewrite :=
            (masked_q ~* 'auth\.(uid|jwt|role)\s*\(' OR masked_q ~* 'current_setting\s*\(')
            OR (masked_wc ~* 'auth\.(uid|jwt|role)\s*\(' OR masked_wc ~* 'current_setting\s*\(');

        IF NOT needs_rewrite THEN
            CONTINUE;
        END IF;

        new_q := NULL;
        new_wc := NULL;

        IF pol.qual IS NOT NULL AND trim(pol.qual) <> '' THEN
            new_q := regexp_replace(pol.qual, '\(\s*select\s+(auth\.(?:uid|jwt|role)\s*\(\s*\))(?:\s+as\s+\w+)?\s*\)', '\1', 'gi');
            new_q := regexp_replace(new_q, '\(\s*select\s+(current_setting\s*\([^)]*\))(?:\s+as\s+\w+)?\s*\)', '\1', 'gi');
            new_q := regexp_replace(new_q, 'auth\.uid\s*\(\s*\)', '(SELECT auth.uid())', 'gi');
            new_q := regexp_replace(new_q, 'auth\.jwt\s*\(\s*\)', '(SELECT auth.jwt())', 'gi');
            new_q := regexp_replace(new_q, 'auth\.role\s*\(\s*\)', '(SELECT auth.role())', 'gi');
            new_q := regexp_replace(new_q, '(current_setting\s*\([^)]*\))', '(SELECT \1)', 'gi');
        END IF;

        IF pol.with_check IS NOT NULL AND trim(pol.with_check) <> '' THEN
            new_wc := regexp_replace(pol.with_check, '\(\s*select\s+(auth\.(?:uid|jwt|role)\s*\(\s*\))(?:\s+as\s+\w+)?\s*\)', '\1', 'gi');
            new_wc := regexp_replace(new_wc, '\(\s*select\s+(current_setting\s*\([^)]*\))(?:\s+as\s+\w+)?\s*\)', '\1', 'gi');
            new_wc := regexp_replace(new_wc, 'auth\.uid\s*\(\s*\)', '(SELECT auth.uid())', 'gi');
            new_wc := regexp_replace(new_wc, 'auth\.jwt\s*\(\s*\)', '(SELECT auth.jwt())', 'gi');
            new_wc := regexp_replace(new_wc, 'auth\.role\s*\(\s*\)', '(SELECT auth.role())', 'gi');
            new_wc := regexp_replace(new_wc, '(current_setting\s*\([^)]*\))', '(SELECT \1)', 'gi');
        END IF;

        perm_sql := CASE WHEN upper(pol.permissive) = 'RESTRICTIVE' THEN 'AS RESTRICTIVE' ELSE 'AS PERMISSIVE' END;
        SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ')
        INTO roles_sql
        FROM unnest(pol.roles) AS r;
        IF roles_sql IS NULL OR roles_sql = '' THEN
            roles_sql := 'PUBLIC';
        END IF;

        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, pol.tablename);

        stmt := format(
            'CREATE POLICY %I ON public.%I %s FOR %s TO %s',
            pol.policyname, pol.tablename, perm_sql, pol.cmd, roles_sql
        );
        IF pol.qual IS NOT NULL AND new_q <> '' THEN
            stmt := stmt || format(' USING (%s)', new_q);
        END IF;
        IF pol.with_check IS NOT NULL AND new_wc <> '' THEN
            stmt := stmt || format(' WITH CHECK (%s)', new_wc);
        END IF;
        stmt := stmt || ';';

        EXECUTE stmt;
    END LOOP;
END $$;


-- ============================================================================
-- Cleanup helper
-- ============================================================================
DROP FUNCTION IF EXISTS public.drop_all_table_policies(text);

NOTIFY pgrst, 'reload schema';

COMMIT;
