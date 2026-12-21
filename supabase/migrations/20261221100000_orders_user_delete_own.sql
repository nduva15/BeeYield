-- Allow authenticated shop customers to delete their own orders (while keeping cross-user isolation)
BEGIN;

DO $$
BEGIN
    IF to_regclass('public.orders') IS NOT NULL THEN
        DROP POLICY IF EXISTS "orders_admin_delete" ON public.orders;
        DROP POLICY IF EXISTS "orders_delete_own_or_admin" ON public.orders;

        CREATE POLICY "orders_delete_own_or_admin" ON public.orders
            FOR DELETE TO authenticated
            USING (
                user_id = (SELECT auth.uid())
                OR (SELECT public.is_admin())
            );
    END IF;
END $$;

COMMIT;
