-- Additive parity migration. Apply only after review; no production application is performed here.
BEGIN;
ALTER TABLE public.materials
  ADD COLUMN folder text NOT NULL DEFAULT '' CHECK (length(folder) <= 80),
  ADD COLUMN favorite boolean NOT NULL DEFAULT false,
  ADD COLUMN source_url text CHECK (source_url IS NULL OR
    (length(source_url) <= 2000 AND source_url ~ '^https://[^/@?#[:space:]]+([/?#]|$)' AND source_url !~ '^https://[^/]*@')),
  ADD COLUMN source_type text CHECK (source_type IS NULL OR source_type = 'transcript');

CREATE FUNCTION public.valid_card_reviews(value jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE item jsonb;
BEGIN
  IF jsonb_typeof(value) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(value) > 200 THEN RETURN false; END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(value) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'grade') IS DISTINCT FROM 'number'
      OR item->>'grade' NOT IN ('0','1','2','3')
      OR jsonb_typeof(item->'on') IS DISTINCT FROM 'string'
      OR item->>'on' !~ '^\d{4}-\d{2}-\d{2}$'
    THEN RETURN false; END IF;
    PERFORM (item->>'on')::date;
  END LOOP;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
ALTER TABLE public.flashcards ADD COLUMN reviews jsonb NOT NULL DEFAULT '[]'
  CHECK (public.valid_card_reviews(reviews));
CREATE INDEX materials_library ON public.materials(user_id, folder, updated_at, id);
CREATE INDEX materials_favorites ON public.materials(user_id, updated_at, id) WHERE favorite;
-- Existing RLS policies, owner foreign keys and v2 import operate on these same tables.
-- v2 introspects real columns, so all new fields participate in the existing transaction.
COMMIT;
