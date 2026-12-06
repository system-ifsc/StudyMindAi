CREATE OR REPLACE FUNCTION public.reserve_ai_credit(p_user_id uuid,p_request_id uuid,p_monthly_limit integer,p_daily_limit integer DEFAULT NULL)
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
 -- Granted credits remain spendable after the plan's daily allowance is exhausted.
 IF month_used >= p_monthly_limit OR (p_daily_limit IS NOT NULL AND day_used >= p_daily_limit) THEN
   IF available < 1 THEN RAISE EXCEPTION 'usage limit exceeded'; END IF;
   bonus := 1;
   UPDATE account_credit_wallets SET balance=balance-1 WHERE user_id=p_user_id;
 END IF;
 INSERT INTO ai_usage_reservations(id,user_id,units,bonus_units) VALUES(p_request_id,p_user_id,1,bonus);
END $$;
