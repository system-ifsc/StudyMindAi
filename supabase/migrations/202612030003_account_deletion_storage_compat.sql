-- Avoid ambiguity with the owner_id column in current Supabase Storage schemas.
CREATE OR REPLACE FUNCTION public.delete_own_account(confirmation text, dry_run boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_account_id uuid := auth.uid();
BEGIN
  IF v_account_id IS NULL THEN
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
    SELECT 1 FROM storage.objects AS object
    WHERE object.bucket_id = 'study-materials'
      AND object.name LIKE v_account_id::text || '/%'
  ) THEN
    RAISE EXCEPTION 'Remove account files before deleting the account';
  END IF;
  -- All account-owned public tables use ON DELETE CASCADE.
  DELETE FROM auth.users AS account WHERE account.id = v_account_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_own_account(text, boolean) TO authenticated;
