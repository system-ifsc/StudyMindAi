CREATE TABLE public.account_credit_wallets (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 balance bigint NOT NULL DEFAULT 0 CHECK(balance >= 0 AND balance <= 9007199253740991)
);
CREATE TABLE public.credit_grants (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 amount bigint NOT NULL CHECK(amount > 0 AND amount <= 9007199253740991),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_usage_reservations ADD COLUMN bonus_units integer NOT NULL DEFAULT 0 CHECK(bonus_units >= 0 AND bonus_units <= units);
ALTER TABLE public.account_credit_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_credit_wallets,public.credit_grants FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.account_credit_wallets,public.credit_grants TO service_role;

CREATE FUNCTION public.grant_ai_credits(p_user_id uuid,p_request_id uuid,p_amount bigint)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE previous credit_grants; available bigint;
BEGIN
 IF p_amount IS NULL OR p_amount < 1 OR p_amount > 9007199253740991 THEN RAISE EXCEPTION 'invalid credits'; END IF;
 INSERT INTO account_credit_wallets(user_id) VALUES(p_user_id) ON CONFLICT DO NOTHING;
 SELECT balance INTO available FROM account_credit_wallets WHERE user_id=p_user_id FOR UPDATE;
 SELECT * INTO previous FROM credit_grants WHERE id=p_request_id;
 IF FOUND THEN
   IF previous.user_id <> p_user_id OR previous.amount <> p_amount THEN RAISE EXCEPTION 'grant conflict'; END IF;
   RETURN;
 END IF;
 IF available > 9007199253740991 - p_amount THEN RAISE EXCEPTION 'credit overflow'; END IF;
 INSERT INTO credit_grants(id,user_id,amount) VALUES(p_request_id,p_user_id,p_amount);
 UPDATE account_credit_wallets SET balance=balance+p_amount WHERE user_id=p_user_id;
END $$;

CREATE FUNCTION public.ai_credit_totals(p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT jsonb_build_object(
   'used',coalesce(sum(units),0),
   'bonus_used',coalesce(sum(bonus_units),0),
   'bonus',coalesce((SELECT balance FROM account_credit_wallets WHERE user_id=p_user_id),0)
 ) FROM ai_usage_reservations
 WHERE user_id=p_user_id AND status <> 'cancelled'
 AND created_at >= date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
 AND created_at < (date_trunc('month',now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
$$;

CREATE FUNCTION public.reserve_ai_credit(p_user_id uuid,p_request_id uuid,p_monthly_limit integer,p_daily_limit integer DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE available bigint; month_used bigint; day_used bigint; bonus integer := 0;
BEGIN
 IF p_monthly_limit IS NULL OR p_monthly_limit < 1 OR (p_daily_limit IS NOT NULL AND p_daily_limit < 1) THEN RAISE EXCEPTION 'invalid limit'; END IF;
 INSERT INTO account_credit_wallets(user_id) VALUES(p_user_id) ON CONFLICT DO NOTHING;
 SELECT balance INTO available FROM account_credit_wallets WHERE user_id=p_user_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM ai_usage_limits WHERE user_id=p_user_id AND NOT enabled) THEN RAISE EXCEPTION 'usage disabled'; END IF;
 IF EXISTS(SELECT 1 FROM ai_usage_reservations WHERE id=p_request_id AND user_id=p_user_id) THEN RETURN; END IF;
 SELECT coalesce(sum(units-bonus_units),0),
   coalesce(sum(units) FILTER(WHERE created_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),0)
 INTO month_used,day_used FROM ai_usage_reservations
 WHERE user_id=p_user_id AND status <> 'cancelled'
 AND created_at >= date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
 AND created_at < (date_trunc('month',now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
 IF p_daily_limit IS NOT NULL AND day_used >= p_daily_limit THEN RAISE EXCEPTION 'usage limit exceeded'; END IF;
 IF month_used >= p_monthly_limit THEN
   IF available < 1 THEN RAISE EXCEPTION 'usage limit exceeded'; END IF;
   bonus := 1;
   UPDATE account_credit_wallets SET balance=balance-1 WHERE user_id=p_user_id;
 END IF;
 INSERT INTO ai_usage_reservations(id,user_id,units,bonus_units) VALUES(p_request_id,p_user_id,1,bonus);
END $$;
REVOKE ALL ON FUNCTION public.grant_ai_credits(uuid,uuid,bigint),public.ai_credit_totals(uuid),public.reserve_ai_credit(uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.grant_ai_credits(uuid,uuid,bigint),public.ai_credit_totals(uuid),public.reserve_ai_credit(uuid,uuid,integer,integer) TO service_role;
