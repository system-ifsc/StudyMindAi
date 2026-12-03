BEGIN;
CREATE TABLE public.user_presence (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_presence_seen ON public.user_presence(last_seen);
ALTER TABLE public.user_presence ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.admin_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid NOT NULL,
  target uuid,
  action text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_created ON public.admin_audit(created_at DESC);
ALTER TABLE public.admin_audit ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.account_access (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  revoked_before timestamptz NOT NULL
);
ALTER TABLE public.account_access ENABLE ROW LEVEL SECURITY;
-- No direct browser policies for privileged metadata. The server uses the service role.
REVOKE ALL ON public.user_presence, public.admin_audit, public.account_access FROM anon, authenticated;
GRANT ALL ON public.user_presence, public.admin_audit, public.account_access TO service_role;

CREATE FUNCTION public.account_access_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users u
    LEFT JOIN public.account_access a ON a.user_id=u.id
    WHERE u.id=auth.uid()
      AND (u.banned_until IS NULL OR u.banned_until<=now())
      AND (a.revoked_before IS NULL OR EXISTS (
        SELECT 1 FROM auth.sessions s WHERE s.user_id=u.id AND s.id::text=auth.jwt()->>'session_id'
      ))
  );
$$;
REVOKE ALL ON FUNCTION public.account_access_allowed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_access_allowed() TO authenticated, service_role;
-- Existing permissive owner policies still apply. Restrictive policies additionally reject
-- banned accounts and tokens issued before an administrative session revocation.
DO $$ DECLARE t record; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public'
    AND tablename NOT IN ('user_presence','admin_audit','account_access')
    AND rowsecurity
  LOOP
    EXECUTE format('CREATE POLICY account_access_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_access_allowed())) WITH CHECK ((SELECT public.account_access_allowed()))',t.tablename);
  END LOOP;
END $$;
CREATE POLICY account_access_guard ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.account_access_allowed())) WITH CHECK ((SELECT public.account_access_allowed()));

CREATE FUNCTION public.admin_revoke_sessions(target_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO public.account_access(user_id,revoked_before) VALUES(target_id,now())
    ON CONFLICT(user_id) DO UPDATE SET revoked_before=excluded.revoked_before;
  DELETE FROM auth.refresh_tokens WHERE user_id::text=target_id::text;
  DELETE FROM auth.sessions WHERE user_id=target_id;
  DELETE FROM public.user_presence WHERE user_id=target_id;
END $$;
REVOKE ALL ON FUNCTION public.admin_revoke_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_sessions(uuid) TO service_role;

CREATE FUNCTION public.admin_accounts(q text DEFAULT '', state text DEFAULT 'all', p_page integer DEFAULT 1)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH accounts AS (
    SELECT u.id, coalesce(u.email,'') email,
      coalesce(p.display_name,u.raw_user_meta_data->>'name','Estudante') name,
      (u.email_confirmed_at IS NOT NULL) confirmed, u.created_at,u.banned_until,h.last_seen,
      coalesce(u.banned_until>now(),false) banned,
      coalesce(h.last_seen>now()-interval '90 seconds' AND (u.banned_until IS NULL OR u.banned_until<=now()),false) online
    FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id
    LEFT JOIN public.user_presence h ON h.user_id=u.id
  ), filtered AS (
    SELECT * FROM accounts
    WHERE (q='' OR strpos(lower(email),lower(q))>0 OR strpos(lower(name),lower(q))>0)
      AND CASE state WHEN 'online' THEN online WHEN 'banned' THEN banned WHEN 'unconfirmed' THEN NOT confirmed ELSE true END
  ), page AS (
    SELECT id,email,name,confirmed,created_at,banned_until,last_seen FROM filtered
    ORDER BY created_at DESC,id LIMIT 20 OFFSET greatest(p_page-1,0)*20
  )
  SELECT jsonb_build_object(
    'users',coalesce((SELECT jsonb_agg(to_jsonb(page)) FROM page),'[]'::jsonb),
    'total',(SELECT count(*) FROM filtered),
    'overview',jsonb_build_object(
      'total',(SELECT count(*) FROM accounts), 'online',(SELECT count(*) FROM accounts WHERE online),
      'banned',(SELECT count(*) FROM accounts WHERE banned), 'unconfirmed',(SELECT count(*) FROM accounts WHERE NOT confirmed),
      'sessions',(SELECT count(*) FROM public.study_sessions),'materials',(SELECT count(*) FROM public.materials)
    )
  );
$$;
REVOKE ALL ON FUNCTION public.admin_accounts(text,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_accounts(text,text,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.delete_own_account(confirmation text, dry_run boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE owner_id uuid := auth.uid();
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.account_access_allowed() THEN
    RAISE EXCEPTION 'Account access revoked';
  END IF;
  IF confirmation IS DISTINCT FROM 'APAGAR' THEN
    RAISE EXCEPTION 'Confirmation required';
  END IF;
  IF dry_run THEN RETURN; END IF;
  IF EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'study-materials'
      AND name LIKE owner_id::text || '/%'
  ) THEN
    RAISE EXCEPTION 'Remove account files before deleting the account';
  END IF;
  -- All account-owned public tables use ON DELETE CASCADE.
  DELETE FROM auth.users WHERE id = owner_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_own_account(text, boolean) TO authenticated;
COMMIT;
