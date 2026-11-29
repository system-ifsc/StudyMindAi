alter table public.academic_documents add column extraction_method text, add column source_sha256 text;
grant select,insert,update on public.profiles,public.subjects,public.materials to service_role;
alter table public.subjects add column academic_key text, add column academic_phase integer, add column academic_hours numeric;
alter table public.materials add column academic_key text;
create unique index subjects_academic_identity on public.subjects(user_id,academic_key) where academic_key is not null;
create unique index materials_academic_identity on public.materials(user_id,academic_key) where academic_key is not null;
create table public.academic_candidates(user_id uuid not null references auth.users(id) on delete cascade,id uuid not null,data jsonb not null,expires_at timestamptz not null,primary key(user_id,id));
create table public.academic_leases(lock_key text primary key,expires_at timestamptz not null);
alter table public.academic_candidates enable row level security;
alter table public.academic_leases enable row level security;
revoke all on public.academic_candidates,public.academic_leases from public,anon,authenticated;
grant all on public.academic_candidates,public.academic_leases to service_role;
-- Only a server-side validated candidate can be applied; browser-supplied curricula are rejected.
create function public.apply_academic_profile(p_user_id uuid,p_identity jsonb,p_document_id uuid,p_subjects jsonb,p_materials jsonb) returns void
language plpgsql security invoker set search_path=public as $$
declare doc jsonb; r jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 select data into doc from academic_candidates where user_id=p_user_id and id=p_document_id and expires_at>now();
 if doc is null then raise exception 'academic candidate expired'; end if;
 if jsonb_typeof(p_subjects)<>'array' or jsonb_array_length(p_subjects)=0 or jsonb_array_length(p_subjects)>500 or jsonb_typeof(p_materials)<>'array' then raise exception 'invalid academic import'; end if;
 for r in select value from jsonb_array_elements(p_subjects) loop
  insert into subjects(id,user_id,name,color,academic_key,academic_phase,academic_hours) values((r->>'id')::uuid,p_user_id,r->>'name',r->>'color',r->>'academic_key',(r->>'academic_phase')::integer,(r->>'academic_hours')::numeric)
  on conflict(id) do update set academic_phase=excluded.academic_phase,academic_hours=excluded.academic_hours where subjects.user_id=p_user_id and subjects.academic_key=excluded.academic_key;
 end loop;
 for r in select value from jsonb_array_elements(p_materials) loop
  insert into materials(id,user_id,name,kind,content,subject_id,academic_key) values((r->>'id')::uuid,p_user_id,r->>'name',r->>'kind',r->>'content',(r->>'subject_id')::uuid,r->>'academic_key')
  on conflict(id) do update set content=excluded.content,updated_at=now() where materials.user_id=p_user_id and materials.academic_key=excluded.academic_key;
 end loop;
 update profiles set academic=jsonb_build_object('identity',p_identity,'document',doc),updated_at=now() where id=p_user_id;
 if not found then raise exception 'profile missing';end if;
end $$;
revoke all on function public.apply_academic_profile(uuid,jsonb,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_academic_profile(uuid,jsonb,uuid,jsonb,jsonb) to service_role;
-- Preserve the existing profile RLS while protecting the authoritative academic snapshot.
create function public.protect_academic_profile() returns trigger language plpgsql set search_path=public as $$
begin
 if current_user not in ('service_role','postgres') then
  if TG_OP='INSERT' and new.academic is not null then raise exception 'use academic selection endpoint';end if;
  if TG_OP='UPDATE' and new.academic is distinct from old.academic then raise exception 'use academic selection endpoint';end if;
 end if;
 return new;
end $$;
create trigger protect_academic_profile before insert or update on public.profiles for each row execute function public.protect_academic_profile();

-- Backup contents do not replace the server-verified academic profile.
-- Backup v2. Storage objects are staged privately before this transaction.
-- Existing migrations and the v1 import function remain unchanged.
CREATE OR REPLACE FUNCTION public.import_full_user_data(payload jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  table_key text; row_data jsonb; columns_sql text; values_sql text;
  tables text[] := ARRAY['subjects','tasks','study_sessions','flashcards','goals','materials','quiz_answers',
    'study_conversations','study_messages','study_message_sources','study_message_feedback',
    'generated_question_sets','generated_questions','generated_question_options','generated_question_sources',
    'question_attempts','question_attempt_answers','material_files'];
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF payload->>'app' IS DISTINCT FROM 'studymind' OR payload->>'version' IS DISTINCT FROM '2'
    OR octet_length(payload::text) > 67108864 OR jsonb_typeof(payload->'records') IS DISTINCT FROM 'object'
    OR jsonb_typeof(payload->'profile') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid full backup'; END IF;
  PERFORM (payload->>'exported_at')::timestamptz;
  FOREACH table_key IN ARRAY tables LOOP
    IF jsonb_typeof(payload->'records'->table_key) IS DISTINCT FROM 'array'
      OR jsonb_array_length(payload->'records'->table_key) > 20000 THEN RAISE EXCEPTION 'invalid backup table'; END IF;
    FOR row_data IN SELECT value FROM jsonb_array_elements(payload->'records'->table_key) LOOP
      IF jsonb_typeof(row_data) <> 'object' OR row_data->>'id' IS NULL THEN RAISE EXCEPTION 'invalid row'; END IF;
      -- Ignore any caller-provided owner. RLS and composite foreign keys stay active.
      row_data := row_data || jsonb_build_object('user_id',uid);
      IF table_key = 'material_files' AND NOT EXISTS (
        SELECT 1 FROM storage.objects WHERE bucket_id='study-materials' AND name=row_data->>'object_path'
          AND split_part(name,'/',1)=uid::text
      ) THEN RAISE EXCEPTION 'original file missing'; END IF;
      -- Only actual columns of the fixed table allowlist; omitted columns keep SQL defaults.
      SELECT string_agg(format('%I',c.column_name),',' ORDER BY c.ordinal_position),
        string_agg(format('r.%I',c.column_name),',' ORDER BY c.ordinal_position)
        INTO columns_sql,values_sql FROM information_schema.columns c
        WHERE c.table_schema='public' AND c.table_name=table_key AND row_data ? c.column_name;
      EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1) r',
        table_key,columns_sql,values_sql,table_key) USING row_data;
    END LOOP;
  END LOOP;
  INSERT INTO profiles(id,display_name,course,objective,weekly_hours,availability,onboarded)
    SELECT uid,r.display_name,r.course,r.objective,r.weekly_hours,r.availability,true
    FROM jsonb_to_record(payload->'profile') r(display_name text,course text,objective text,weekly_hours integer,availability integer[])
    ON CONFLICT(id) DO UPDATE SET display_name=EXCLUDED.display_name,course=EXCLUDED.course,
      objective=EXCLUDED.objective,weekly_hours=EXCLUDED.weekly_hours,availability=EXCLUDED.availability,
      onboarded=true,updated_at=now();
END $$;
REVOKE ALL ON FUNCTION public.import_full_user_data(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.import_full_user_data(jsonb) TO authenticated;
