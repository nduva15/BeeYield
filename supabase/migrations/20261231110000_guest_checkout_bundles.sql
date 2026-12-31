-- PRD #4: Express Guest M-Pesa Checkout, Atomic Stock Deduction & HoneyTrace QR Reorder
-- Security guardrail: public.orders remains strictly locked against anon SELECT;
-- guest receipt and status reads flow exclusively through signed X-Guest-Order-Token API routes.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS ref_batch_code TEXT,
  ADD COLUMN IF NOT EXISTS guest_phone_hash TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS stock_decremented BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key_unique
  ON public.orders (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_ref_batch_code
  ON public.orders (ref_batch_code)
  WHERE ref_batch_code IS NOT NULL;

-- Ensure verified-jar loyalty coupon BEE10 (10% off) exists idempotently
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'coupons'
  ) THEN
    INSERT INTO public.coupons (code, discount_percent, min_order_kes, is_active)
    VALUES ('BEE10', 10, 0, TRUE)
    ON CONFLICT (code) DO NOTHING;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
