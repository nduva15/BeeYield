-- Multi-Tenant BeeYield & Shop Dashboard Security Guardrails
-- Preserves single-admin lockdown (timothynduva349@gmail.com) while enforcing
-- strict per-user isolation, shop membership tenant isolation, and security audit logging.

-- 1. Shops registry (if not already present)
CREATE TABLE IF NOT EXISTS public.shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Explicit Shop Memberships (blocks Cross-Shop IDOR)
CREATE TABLE IF NOT EXISTS public.shop_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'staff')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, shop_id)
);

CREATE INDEX IF NOT EXISTS idx_shop_memberships_user_shop
  ON public.shop_memberships (user_id, shop_id)
  WHERE status = 'active';

-- 3. Reusable Tenant-Isolation RLS Helper
CREATE OR REPLACE FUNCTION public.has_active_shop_access(
  target_shop_id uuid,
  allowed_roles text[] DEFAULT ARRAY['owner', 'manager']
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shop_memberships sm
    JOIN public.shops s ON s.id = sm.shop_id
    WHERE sm.user_id = auth.uid()
      AND sm.shop_id = target_shop_id
      AND sm.status = 'active'
      AND s.status = 'active'
      AND sm.role = ANY (allowed_roles)
  );
$$;

ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shops_member_read ON public.shops;
CREATE POLICY shops_member_read ON public.shops
  FOR SELECT
  USING (
    public.is_sole_verified_admin()
    OR EXISTS (
      SELECT 1 FROM public.shop_memberships sm
      WHERE sm.shop_id = public.shops.id
        AND sm.user_id = auth.uid()
        AND sm.status = 'active'
    )
  );

DROP POLICY IF EXISTS shops_owner_update ON public.shops;
CREATE POLICY shops_owner_update ON public.shops
  FOR UPDATE
  USING (public.is_sole_verified_admin() OR public.has_active_shop_access(id, ARRAY['owner']))
  WITH CHECK (public.is_sole_verified_admin() OR public.has_active_shop_access(id, ARRAY['owner']));

DROP POLICY IF EXISTS shop_memberships_self_or_admin_read ON public.shop_memberships;
CREATE POLICY shop_memberships_self_or_admin_read ON public.shop_memberships
  FOR SELECT
  USING (public.is_sole_verified_admin() OR user_id = auth.uid());

-- 4. Security Audit Logs (append-only, never stores passwords/tokens/cookies; admin-readable only)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  user_id uuid,
  target_shop_id uuid,
  ip_address text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_created
  ON public.security_audit_logs (created_at DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS security_audit_admin_read ON public.security_audit_logs;
CREATE POLICY security_audit_admin_read ON public.security_audit_logs
  FOR SELECT
  USING (public.is_sole_verified_admin());

-- 5. Add token_version to public.profiles (if present) for instant session revocation
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'profiles'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'token_version'
  ) THEN
    ALTER TABLE public.profiles ADD COLUMN token_version integer NOT NULL DEFAULT 1;
  END IF;
END $$;
