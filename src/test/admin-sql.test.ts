// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import deletionFix from "../../supabase/migrations/202612030003_account_deletion_storage_compat.sql?raw";
import migration from "../../supabase/migrations/202612030002_admin.sql?raw";
it("admin cloud restringe RPCs e impede acesso com banimento ou sessão revogada", async () => {
  const db = new PGlite();
  const id = "11111111-1111-4111-8111-111111111111",
    other = "22222222-2222-4222-8222-222222222222";
  const session = "33333333-3333-4333-8333-333333333333";
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE SCHEMA storage;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb, email_confirmed_at timestamptz, created_at timestamptz DEFAULT now(),banned_until timestamptz);
      CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
      CREATE TABLE auth.refresh_tokens(user_id text);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.user_id',true),'')::uuid $$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('session_id',current_setting('test.session_id',true)) $$;
      CREATE TABLE public.profiles(id uuid REFERENCES auth.users(id) ON DELETE CASCADE, display_name text);
      CREATE TABLE public.study_sessions(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
      CREATE TABLE public.materials(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
      CREATE TABLE storage.objects(name text,bucket_id text DEFAULT 'study-materials');
      ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      CREATE POLICY own_profile ON public.profiles TO authenticated USING(id=auth.uid()) WITH CHECK(id=auth.uid());
      CREATE POLICY own_sessions ON public.study_sessions TO authenticated USING(user_id=auth.uid());
      CREATE POLICY own_materials ON public.materials TO authenticated USING(user_id=auth.uid());
      CREATE POLICY own_storage ON storage.objects TO authenticated USING(name LIKE auth.uid()::text || '/%');
      GRANT USAGE ON SCHEMA public,auth,storage TO authenticated,service_role;
      GRANT SELECT ON public.profiles,public.study_sessions,public.materials,storage.objects TO authenticated;
    `);
    await db.exec(migration);
    await db.exec(deletionFix);
    await db.query(
      "INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES($1,'first@example.com',now(),'{}'),($2,'other@example.com',now(),'{}')",
      [id, other],
    );
    await db.query("INSERT INTO auth.sessions VALUES($1,$2)", [session, id]);
    await db.query("INSERT INTO public.profiles VALUES($1,'Primeiro'),($2,'Outro')", [id, other]);
    await db.query("INSERT INTO storage.objects(name) VALUES($1),($2)", [
      `${id}/file`,
      `${other}/file`,
    ]);
    await db.query("SELECT set_config('test.user_id',$1,false)", [id]);
    await db.query("SELECT set_config('test.session_id',$1,false)", [session]);
    await db.exec("SET ROLE authenticated");
    expect((await db.query("SELECT * FROM public.profiles")).rows).toEqual([
      { id, display_name: "Primeiro" },
    ]);
    expect((await db.query("SELECT * FROM storage.objects")).rows).toHaveLength(1);
    await expect(db.query("SELECT public.admin_accounts() ")).rejects.toThrow("permission denied");
    await expect(db.query("SELECT public.admin_revoke_sessions($1)", [other])).rejects.toThrow(
      "permission denied",
    );
    await expect(
      db.query("INSERT INTO public.admin_audit(actor,action,reason) VALUES($1,'fake','fake')", [
        id,
      ]),
    ).rejects.toThrow("permission denied");
    await db.exec("RESET ROLE");
    await db.query("UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id=$1", [id]);
    await db.exec("SET ROLE authenticated");
    expect((await db.query("SELECT * FROM public.profiles")).rows).toEqual([]);
    await expect(db.query("SELECT public.delete_own_account('APAGAR',true)")).rejects.toThrow(
      "Account access revoked",
    );
    expect((await db.query("SELECT * FROM storage.objects")).rows).toEqual([]);
    await db.exec("RESET ROLE");
    await db.query("UPDATE auth.users SET banned_until=NULL WHERE id=$1", [id]);
    await db.query("SELECT public.admin_revoke_sessions($1)", [id]);
    await db.exec("SET ROLE authenticated");
    expect((await db.query("SELECT * FROM public.profiles")).rows).toEqual([]);
    await expect(db.query("SELECT public.delete_own_account('APAGAR',true)")).rejects.toThrow(
      "Account access revoked",
    );
    await db.exec("RESET ROLE");
    const newSession = "44444444-4444-4444-8444-444444444444";
    await db.query("INSERT INTO auth.sessions VALUES($1,$2)", [newSession, id]);
    await db.query("SELECT set_config('test.session_id',$1,false)", [newSession]);
    await db.exec("SET ROLE authenticated");
    expect((await db.query("SELECT * FROM public.profiles")).rows).toHaveLength(1);
    await db.exec("RESET ROLE");
    const result = await db.query<{ result: { total: number; users: { email: string }[] } }>(
      "SELECT public.admin_accounts('other@','all',1) result",
    );
    expect(result.rows[0]?.result.total).toBe(1);
    expect(result.rows[0]?.result.users[0]?.email).toBe("other@example.com");
  } finally {
    await db.close();
  }
}, 20000);
