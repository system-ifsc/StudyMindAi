// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import fix from "../../supabase/migrations/202612030003_account_deletion_storage_compat.sql?raw";
import migration from "../../supabase/migrations/202612030001_delete_own_account.sql?raw";

it("RPC exige sessão e confirmação e só apaga o usuário atual após limpar os arquivos", async () => {
  const db = new PGlite();
  const owner = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth; CREATE SCHEMA storage;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        $$ SELECT nullif(current_setting('test.user_id', true), '')::uuid $$;
      CREATE TABLE storage.objects(bucket_id text, name text, owner_id text);
      CREATE FUNCTION public.account_access_allowed() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
      CREATE TABLE public.profiles(id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
    `);
    await db.exec(migration);
    await db.exec(fix);
    await db.query("INSERT INTO auth.users VALUES ($1),($2)", [owner, other]);
    await db.query("INSERT INTO public.profiles VALUES ($1),($2)", [owner, other]);
    await expect(db.query("SELECT public.delete_own_account('APAGAR')")).rejects.toThrow(
      "Authentication required",
    );
    await db.query("SELECT set_config('test.user_id', $1, false)", [owner]);
    await expect(db.query("SELECT public.delete_own_account('wrong')")).rejects.toThrow(
      "Confirmation required",
    );
    await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('study-materials', $1)", [
      `${owner}/file.pdf`,
    ]);
    await db.query("SELECT public.delete_own_account('APAGAR', true)");
    expect((await db.query("SELECT * FROM auth.users")).rows).toHaveLength(2);
    await expect(db.query("SELECT public.delete_own_account('APAGAR')")).rejects.toThrow(
      "Remove account files",
    );
    await db.exec("DELETE FROM storage.objects");
    await db.query("SELECT public.delete_own_account('APAGAR')");
    expect((await db.query("SELECT * FROM auth.users")).rows).toEqual([{ id: other }]);
    expect((await db.query("SELECT * FROM public.profiles")).rows).toEqual([{ id: other }]);
    expect(
      (
        await db.query(
          "SELECT has_function_privilege('anon', 'public.delete_own_account(text,boolean)', 'EXECUTE') allowed",
        )
      ).rows,
    ).toEqual([{ allowed: false }]);
  } finally {
    await db.close();
  }
}, 20000);
