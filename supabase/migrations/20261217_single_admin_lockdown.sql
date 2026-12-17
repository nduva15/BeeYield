-- Layer 4 Database Lockdown: Single Sole Admin Enforcement
-- Sole authorized admin email: timothynduva349@gmail.com
-- Safe, idempotent migration for Supabase / PostgreSQL.

-- 1. Reusable RLS helper: returns TRUE ONLY for verified timothynduva349@gmail.com JWT
CREATE OR REPLACE FUNCTION public.is_sole_verified_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', ''))) = 'timothynduva349@gmail.com'
    AND (
      COALESCE((auth.jwt() -> 'user_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
      OR EXISTS (
        SELECT 1
        FROM auth.users u
        WHERE u.id = auth.uid()
          AND LOWER(TRIM(COALESCE(u.email, ''))) = 'timothynduva349@gmail.com'
          AND u.email_confirmed_at IS NOT NULL
      )
    );
$$;

-- 2. Lock down public.profiles (if present)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'profiles'
  ) THEN
    -- Demote all non-sole-admin accounts if role / is_admin columns exist
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'role'
    ) THEN
      EXECUTE $sql$
        UPDATE public.profiles
        SET role = 'user'
        WHERE LOWER(TRIM(COALESCE(email, ''))) <> 'timothynduva349@gmail.com'
          AND LOWER(TRIM(COALESCE(role, ''))) IN ('admin', 'super_admin', 'staff');
      $sql$;

      EXECUTE $sql$
        UPDATE public.profiles
        SET role = 'admin'
        WHERE LOWER(TRIM(COALESCE(email, ''))) = 'timothynduva349@gmail.com';
      $sql$;

      ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS single_admin_only_role;
      ALTER TABLE public.profiles
        ADD CONSTRAINT single_admin_only_role
        CHECK (
          LOWER(TRIM(COALESCE(role, 'user'))) NOT IN ('admin', 'super_admin')
          OR LOWER(TRIM(COALESCE(email, ''))) = 'timothynduva349@gmail.com'
        );
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_admin'
    ) THEN
      EXECUTE $sql$
        UPDATE public.profiles
        SET is_admin = FALSE
        WHERE LOWER(TRIM(COALESCE(email, ''))) <> 'timothynduva349@gmail.com'
          AND is_admin IS TRUE;
      $sql$;

      EXECUTE $sql$
        UPDATE public.profiles
        SET is_admin = TRUE
        WHERE LOWER(TRIM(COALESCE(email, ''))) = 'timothynduva349@gmail.com';
      $sql$;

      ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS single_admin_only_flag;
      ALTER TABLE public.profiles
        ADD CONSTRAINT single_admin_only_flag
        CHECK (
          COALESCE(is_admin, FALSE) = FALSE
          OR LOWER(TRIM(COALESCE(email, ''))) = 'timothynduva349@gmail.com'
        );
    END IF;
  END IF;
END $$;

-- 3. Lock down public.users (if present)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'users'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'role'
    ) AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'is_admin'
    ) THEN
      UPDATE public.users
      SET role = 'user', is_admin = FALSE
      WHERE LOWER(TRIM(COALESCE(email, ''))) <> 'timothynduva349@gmail.com';

      UPDATE public.users
      SET role = 'admin', is_admin = TRUE
      WHERE LOWER(TRIM(COALESCE(email, ''))) = 'timothynduva349@gmail.com';

      ALTER TABLE public.users DROP CONSTRAINT IF EXISTS single_admin_only;
      ALTER TABLE public.users
        ADD CONSTRAINT single_admin_only
        CHECK (
          (LOWER(TRIM(COALESCE(role, 'user'))) NOT IN ('admin', 'super_admin') AND COALESCE(is_admin, FALSE) = FALSE)
          OR LOWER(TRIM(COALESCE(email, ''))) = 'timothynduva349@gmail.com'
        );
    END IF;
  END IF;
END $$;

-- 4. Strip forged admin roles from auth.users raw_user_meta_data / raw_app_meta_data for all other emails
UPDATE auth.users
SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) - 'role' - 'is_admin' - 'isAdmin'
WHERE LOWER(TRIM(COALESCE(email, ''))) <> 'timothynduva349@gmail.com'
  AND (
    LOWER(TRIM(COALESCE(raw_user_meta_data ->> 'role', ''))) IN ('admin', 'super_admin', 'staff')
    OR COALESCE((raw_user_meta_data ->> 'is_admin')::boolean, FALSE) = TRUE
    OR COALESCE((raw_user_meta_data ->> 'isAdmin')::boolean, FALSE) = TRUE
  );

-- 5. Invalidate active refresh tokens / sessions for any previously elevated non-sole-admin accounts
DELETE FROM auth.sessions
WHERE user_id IN (
  SELECT id FROM auth.users
  WHERE LOWER(TRIM(COALESCE(email, ''))) <> 'timothynduva349@gmail.com'
    AND LOWER(TRIM(COALESCE(raw_app_meta_data ->> 'role', ''))) IN ('admin', 'super_admin', 'staff')
);

-- Verification query (run manually in Supabase SQL Editor after applying):
-- SELECT email, raw_user_meta_data->>'role' AS user_role, email_confirmed_at FROM auth.users
-- WHERE LOWER(TRIM(email)) = 'timothynduva349@gmail.com' OR raw_user_meta_data->>'role' IN ('admin', 'super_admin');
