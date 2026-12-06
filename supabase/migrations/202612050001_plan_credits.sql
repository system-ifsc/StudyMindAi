-- Trusted plan assignments. Client-facing profile updates cannot change subscriptions.
CREATE TABLE public.account_plans (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('free','premium','premium_plus')),
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.account_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_plans FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.account_plans TO service_role;

CREATE FUNCTION public.ai_credit_usage(p_user_id uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT coalesce(sum(units),0) FROM ai_usage_reservations
  WHERE user_id=p_user_id AND status <> 'cancelled'
  AND created_at >= date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
  AND created_at < (date_trunc('month',now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
$$;
REVOKE ALL ON FUNCTION public.ai_credit_usage(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_credit_usage(uuid) TO service_role;
