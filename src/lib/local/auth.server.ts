import { avatarSchema } from "@/lib/core/avatar";
import { sendAuthEmail } from "@/lib/auth/mail.server";
import { loginAllowed } from "@/lib/core/login-access";
import type { DatabaseSync } from "node:sqlite";
import { isIP } from "node:net";
import { AUTH_WINDOW_MS, authBuckets, authAttemptAllowed } from "@/lib/core/auth-limits";
import {
  randomBytes,
  randomUUID,
  scrypt,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { localDatabase, transaction } from "./database.server";

const derive = promisify(scrypt);
// Bound expensive password work; saturation is short lived and does not lock accounts.
let activeDerivations = 0;
async function deriveKey(password: string, salt: string) {
  if (activeDerivations >= 8)
    throw new LocalError("Servidor ocupado. Tente novamente em instantes.", 503);
  activeDerivations++;
  try {
    return (await derive(password, salt, 64)) as Buffer;
  } finally {
    activeDerivations--;
  }
}
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const COOKIE = "studymind_session";
const TTL = 7 * 86400000;
const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(128),
});
const publicUser = (row: User) => ({
  id: row.id,
  email: row.email,
  user_metadata: { name: row.name },
});
type User = {
  id: string;
  email: string;
  name: string;
  password: string;
  recovery: string;
  email_confirmed: number;
  banned_until: string | null;
  profile: string;
};
export class LocalError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
async function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt);
  return `${salt}:${key.toString("hex")}`;
}
async function matches(password: string, encoded: string) {
  const [salt, expected] = encoded.split(":");
  if (!salt || !expected) return false;
  const key = await deriveKey(password, salt);
  const stored = Buffer.from(expected, "hex");
  return stored.length === key.length && timingSafeEqual(stored, key);
}
const signingKeys = new WeakMap<DatabaseSync, string>();
function signingKey() {
  const db = localDatabase();
  const cached = signingKeys.get(db);
  if (cached) return cached;
  db.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES('signing_key',?)").run(
    randomBytes(32).toString("hex"),
  );
  const key = (
    db.prepare("SELECT value FROM settings WHERE key='signing_key'").get() as { value: string }
  ).value;
  signingKeys.set(db, key);
  return key;
}
function accessToken(sessionId: string) {
  const payload = Buffer.from(
    JSON.stringify({ sessionId, expires: Date.now() + 15 * 60000 }),
  ).toString("base64url");
  return `${payload}.${createHmac("sha256", signingKey()).update(payload).digest("base64url")}`;
}
export function verifyLocalBearer(token: string) {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = createHmac("sha256", signingKey()).update(payload).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      sessionId: string;
      expires: number;
    };
    if (!Number.isFinite(body.expires) || body.expires < Date.now()) return null;
    return sessionById(body.sessionId);
  } catch {
    return null;
  }
}
function sessionById(id: string) {
  const db = localDatabase();
  const session = db
    .prepare("SELECT owner FROM sessions WHERE id=? AND expires>?")
    .get(id, Date.now()) as { owner: string } | undefined;
  if (!session) return null;
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(session.owner) as User | undefined;
  return user &&
    loginAllowed(user.email, process.env["LOGIN_ALLOWED_EMAILS"] || "") &&
    (!user.banned_until || Date.parse(user.banned_until) <= Date.now())
    ? { user: publicUser(user), access_token: accessToken(id) }
    : null;
}
export function cookieSessionId(request: Request) {
  const raw = request.headers
    .get("cookie")
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(COOKIE + "="))
    ?.slice(COOKIE.length + 1);
  return raw ? hash(raw) : null;
}
export function localSession(request: Request) {
  const id = cookieSessionId(request);
  return id ? sessionById(id) : null;
}
function sessionCookie(raw: string, request: Request, maxAge = TTL / 1000) {
  return `${COOKIE}=${raw}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${new URL(process.env["APP_ORIGIN"] || request.url).protocol === "https:" ? "; Secure" : ""}`;
}
function newSession(user: User, request: Request) {
  const db = localDatabase();
  const raw = randomBytes(32).toString("base64url");
  const id = hash(raw);
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO sessions(id,owner,expires) VALUES(?,?,?)").run(
    id,
    user.id,
    Date.now() + TTL,
  );
  return {
    data: {
      user: publicUser(user),
      session: { user: publicUser(user), access_token: accessToken(id) },
    },
    cookie: sessionCookie(raw, request),
  };
}
function limit(email: string, request: Request, peer?: string) {
  const db = localDatabase();
  const now = Date.now();
  // Ignore spoofable forwarding headers by default. An opted-in reverse proxy must overwrite x-real-ip.
  const rawSource =
    process.env["AUTH_TRUST_PROXY"] === "true" ? request.headers.get("x-real-ip")?.trim() : peer;
  const source = rawSource && isIP(rawSource) ? hash(rawSource) : undefined;
  return transaction(() => {
    db.prepare("DELETE FROM attempts WHERE at<?").run(now - AUTH_WINDOW_MS);
    const buckets = authBuckets(hash(email), source);
    for (const bucket of buckets) {
      const count = (
        db
          .prepare("SELECT count(*) AS n FROM attempts WHERE key=? AND at>=?")
          .get(bucket.key, now - AUTH_WINDOW_MS) as { n: number }
      ).n;
      if (!authAttemptAllowed(count, bucket.limit))
        throw new LocalError(
          "Muitas tentativas para esta conta ou origem. Aguarde 15 minutos.",
          429,
        );
    }
    let sourceAttempt: number | bigint | undefined;
    for (const bucket of buckets) {
      const row = db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(bucket.key, now);
      if (bucket.key.startsWith("source:")) sourceAttempt = row.lastInsertRowid;
    }
    return sourceAttempt;
  });
}
function clearAccountAttempts(email: string, sourceAttempt?: number | bigint) {
  localDatabase()
    .prepare("DELETE FROM attempts WHERE key=?")
    .run(`account:${hash(email)}`);
  // A successful login removes only its own reservation, preserving failures from this IP.
  if (sourceAttempt !== undefined)
    localDatabase().prepare("DELETE FROM attempts WHERE rowid=?").run(sourceAttempt);
}
export async function handleLocalAuth(
  action: string,
  body: Record<string, unknown>,
  request: Request,
  peer?: string,
) {
  const db = localDatabase();
  if (action === "session") return { data: { session: localSession(request) } };
  if (action === "delete-account") {
    const session = localSession(request);
    if (!session) throw new LocalError("Entre na sua conta.", 401);
    const { createLocalRepo } = await import("@/lib/repo/local.server");
    await createLocalRepo(session.user.id).deleteAccount!(
      z.literal("APAGAR").parse(body["confirmation"]),
    );
    return { data: {}, cookie: sessionCookie("", request, 0) };
  }
  if (action === "logout") {
    db.prepare("DELETE FROM sessions WHERE id=?").run(cookieSessionId(request) ?? "");
    return { data: {}, cookie: sessionCookie("", request, 0) };
  }
  if (action === "signup" || action === "login") {
    if (action === "signup" && process.env["LOGIN_ALLOWED_EMAILS"]?.trim())
      throw new LocalError(
        "Cadastro público desativado. Acesso restrito às contas autorizadas.",
        403,
      );
    const parsed = credentials.parse(body);
    const sourceAttempt = limit(parsed.email, request, peer);
    if (!loginAllowed(parsed.email, process.env["LOGIN_ALLOWED_EMAILS"] || ""))
      throw new LocalError("Acesso restrito às contas autorizadas.", 403);
    const user = db.prepare("SELECT * FROM users WHERE email=?").get(parsed.email) as
      User | undefined;
    if (action === "signup") {
      if (user) throw new LocalError("Este e-mail já tem conta. Faça login.", 409);
      const name = z.string().trim().min(1).max(80).parse(body["name"]);
      const encoded = await passwordHash(parsed.password);
      const recovery = randomBytes(24).toString("hex");
      const id = randomUUID();
      const profile = {
        avatar_url: avatarSchema.parse(body["avatar_url"] ?? null),
        id,
        display_name: name,
        course: "",
        objective: "",
        weekly_hours: 8,
        availability: [60, 60, 60, 60, 60, 0, 0],
        onboarded: false,
      };
      // Validate mail configuration and deliver before returning any success.
      const token = randomBytes(32).toString("hex");
      transaction(() => {
        db.prepare(
          "INSERT INTO users(id,email,name,password,recovery,profile,email_confirmed) VALUES(?,?,?,?,?,?,0)",
        ).run(id, parsed.email, name, encoded, hash(recovery), JSON.stringify(profile));
        db.prepare("UPDATE users SET created_at=? WHERE id=?").run(new Date().toISOString(), id);
        db.prepare(
          "INSERT INTO auth_email_tokens(token_hash,owner,purpose,expires_at) VALUES(?,?,'confirm',?)",
        ).run(hash(token), id, Date.now() + 86400000);
      });
      try {
        await sendAuthEmail(parsed.email, "confirm", token);
      } catch {
        // Remove only this still-pending signup when delivery failed, so it can be retried.
        db.prepare("DELETE FROM users WHERE id=? AND email_confirmed=0").run(id);
        throw new LocalError(
          "Não foi possível enviar a confirmação. Verifique o serviço de e-mail do servidor e tente novamente.",
          503,
        );
      }
      clearAccountAttempts(parsed.email, sourceAttempt);
      return { data: { user: { id, email: parsed.email }, session: null } };
    }
    // Always derive a key, including unknown addresses, to reduce timing differences.
    const valid = await matches(
      parsed.password,
      user?.password ?? "00000000000000000000000000000000:" + "00".repeat(64),
    );
    if (!user || !valid) throw new LocalError("E-mail ou senha incorretos.", 401);
    if (user.banned_until && Date.parse(user.banned_until) > Date.now())
      throw new LocalError("Esta conta está bloqueada. Entre em contato com o suporte.", 403);
    if (!user.email_confirmed) throw new LocalError("Confirme seu e-mail antes de entrar.", 403);
    clearAccountAttempts(parsed.email, sourceAttempt);
    return newSession(user, request);
  }
  if (action === "request-reset" || action === "resend-confirmation") {
    const email = z
      .email()
      .max(254)
      .parse(
        String(body["email"] ?? "")
          .trim()
          .toLowerCase(),
      );
    limit(email, request, peer);
    const user = db.prepare("SELECT * FROM users WHERE email=?").get(email) as User | undefined;
    const purpose = action === "request-reset" ? "reset" : "confirm";
    if (user && (purpose === "reset" || !user.email_confirmed)) {
      const token = randomBytes(32).toString("hex");
      db.prepare(
        "INSERT INTO auth_email_tokens(token_hash,owner,purpose,expires_at) VALUES(?,?,?,?)",
      ).run(hash(token), user.id, purpose, Date.now() + (purpose === "reset" ? 1800000 : 86400000));
      try {
        await sendAuthEmail(email, purpose, token);
      } catch {
        db.prepare("DELETE FROM auth_email_tokens WHERE token_hash=?").run(hash(token));
        throw new LocalError("Não foi possível enviar o e-mail. Tente novamente mais tarde.", 503);
      }
    }
    return { data: { sent: true } };
  }
  if (action === "confirm-email" || action === "reset-password") {
    const token = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(body["token"]);
    limit("token:" + hash(token), request, peer);
    const purpose = action === "confirm-email" ? "confirm" : "reset";
    const encoded =
      purpose === "reset"
        ? await passwordHash(credentials.shape.password.parse(body["password"]))
        : null;
    const recovery = randomBytes(24).toString("hex");
    return transaction(() => {
      const record = db
        .prepare(
          "SELECT owner FROM auth_email_tokens WHERE token_hash=? AND purpose=? AND expires_at>?",
        )
        .get(hash(token), purpose, Date.now()) as { owner: string } | undefined;
      if (!record)
        throw new LocalError("O link expirou ou já foi usado. Solicite um novo link.", 400);
      if (purpose === "confirm")
        db.prepare("UPDATE users SET email_confirmed=1 WHERE id=?").run(record.owner);
      else {
        db.prepare("UPDATE users SET password=?,recovery=? WHERE id=?").run(
          encoded,
          hash(recovery),
          record.owner,
        );
        db.prepare("DELETE FROM sessions WHERE owner=?").run(record.owner);
      }
      db.prepare("DELETE FROM auth_email_tokens WHERE owner=? AND purpose=?").run(
        record.owner,
        purpose,
      );
      return {
        data: { confirmed: purpose === "confirm" },
        ...(purpose === "reset" ? { cookie: sessionCookie("", request, 0) } : {}),
      };
    });
  }
  if (action === "recover") {
    const parsed = credentials.extend({ code: z.string().trim().min(1).max(128) }).parse(body);
    const sourceAttempt = limit(parsed.email, request, peer);
    const user = db.prepare("SELECT * FROM users WHERE email=?").get(parsed.email) as
      User | undefined;
    const actual = Buffer.from(hash(parsed.code), "hex");
    const expected = Buffer.from(user?.recovery ?? "00".repeat(32), "hex");
    if (!user || !timingSafeEqual(actual, expected))
      throw new LocalError("E-mail ou código de recuperação inválido.", 401);
    const encoded = await passwordHash(parsed.password);
    const replacement = randomBytes(24).toString("hex");
    transaction(() => {
      // A concurrent recovery can use the code only once.
      const result = db
        .prepare("UPDATE users SET password=?,recovery=? WHERE id=? AND recovery=?")
        .run(encoded, hash(replacement), user.id, user.recovery);
      if (!result.changes) throw new LocalError("Código já utilizado.", 409);
      db.prepare("DELETE FROM sessions WHERE owner=?").run(user.id);
    });
    clearAccountAttempts(parsed.email, sourceAttempt);
    return { data: { recovery_code: replacement }, cookie: sessionCookie("", request, 0) };
  }
  throw new LocalError("Operação de autenticação inválida.");
}
