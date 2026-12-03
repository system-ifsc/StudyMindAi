-- Storage objects must be removed using the Storage API before deleting auth.users.
CREATE FUNCTION public.delete_own_account(confirmation text, dry_run boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE owner_id uuid := auth.uid();
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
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
