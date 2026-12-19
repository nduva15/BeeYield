-- Privacy-safe customer insights table for Shop CEBA AI.
-- Strictly NO PII (email, phone, name, address, card number, M-Pesa code)
-- and NO BeeYield internal revenue/profit columns.

BEGIN;

CREATE TABLE IF NOT EXISTS public.shop_ceba_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_hash text,
  intent_category text CHECK (
    intent_category IN (
      'order_status',
      'delivery_tracking',
      'payment_help',
      'product_info',
      'returns_refunds',
      'wallet_balance',
      'account_help',
      'general_faq',
      'financial_blocked',
      'greeting',
      'other'
    )
  ) DEFAULT 'other',
  topic_tags text[] DEFAULT '{}',
  language text CHECK (language IN ('en', 'sw', 'sheng')) DEFAULT 'en',
  sentiment text CHECK (sentiment IN ('positive', 'neutral', 'frustrated', 'unknown')) DEFAULT 'unknown',
  resolved boolean DEFAULT true,
  financial_blocked boolean DEFAULT false,
  scrubbed_query_summary text,
  feedback_rating smallint CHECK (feedback_rating IN (-1, 0, 1)) DEFAULT 0,
  feedback_reason text,
  channel text DEFAULT 'shop_dashboard',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shop_ceba_insights_created_at
  ON public.shop_ceba_insights (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_shop_ceba_insights_intent_category
  ON public.shop_ceba_insights (intent_category);

CREATE INDEX IF NOT EXISTS idx_shop_ceba_insights_financial_blocked
  ON public.shop_ceba_insights (financial_blocked)
  WHERE financial_blocked = true;

CREATE INDEX IF NOT EXISTS idx_shop_ceba_insights_customer_hash
  ON public.shop_ceba_insights (customer_hash)
  WHERE customer_hash IS NOT NULL;

-- Strict Row-Level Security: admin read-only, service_role full access.
ALTER TABLE public.shop_ceba_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ceba_insights FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.shop_ceba_insights FROM public, anon, authenticated;
GRANT ALL ON TABLE public.shop_ceba_insights TO service_role;

DROP POLICY IF EXISTS "shop_ceba_insights_admin_select" ON public.shop_ceba_insights;
CREATE POLICY "shop_ceba_insights_admin_select"
  ON public.shop_ceba_insights
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "shop_ceba_insights_service_role_all" ON public.shop_ceba_insights;
CREATE POLICY "shop_ceba_insights_service_role_all"
  ON public.shop_ceba_insights
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
