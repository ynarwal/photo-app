import { hashToken, SESSION_TTL_S } from "../../core/host-session";
import { randomToken } from "../../core/event";
import type { LoginTokensRow } from "../../core/db-rows.generated";

type TokenEmail = Pick<LoginTokensRow, "email">;

export const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
const LOGIN_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const LOGIN_LIMIT_PER_EMAIL = 5;
const LOGIN_LIMIT_PER_IP = 20;
const LOGIN_CODE_MAX_ATTEMPTS = 5;
const WRONG_CODES_PER_IP = 10;

export async function isOverSignInLimit(env: Env, ip: string, email: string, now: number): Promise<boolean> {
  // Tokens have no created_at; it is expires_at minus the token lifetime.
  const recent = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND attempted_at > ?) AS by_ip,
      (SELECT COUNT(*) FROM login_tokens WHERE email = ? AND expires_at > ?) AS by_email`,
  )
    .bind(ip, now - LOGIN_LIMIT_WINDOW_MS, email, now - LOGIN_LIMIT_WINDOW_MS + LOGIN_TOKEN_TTL_MS)
    .first<{ by_ip: number; by_email: number }>();
  return recent!.by_ip >= LOGIN_LIMIT_PER_IP || recent!.by_email >= LOGIN_LIMIT_PER_EMAIL;
}

// Saves the token and counts the attempt against the address it came from.
export async function saveLoginToken(env: Env, ip: string, token: string, email: string, code: string, browserHash: string, now: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO login_attempts (ip, attempted_at) VALUES (?, ?)").bind(ip, now),
    env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at, code, browser_hash) VALUES (?, ?, ?, ?, ?)")
      .bind(await hashToken(token), email, now + LOGIN_TOKEN_TTL_MS, code, browserHash),
  ]);
}

export async function isLoginTokenUsable(env: Env, token: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS usable FROM login_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?")
    .bind(await hashToken(token), Date.now())
    .first();
  return row !== null;
}

export async function useLoginToken(env: Env, token: string): Promise<string | null> {
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
  )
    .bind(Date.now(), await hashToken(token), Date.now())
    .first<TokenEmail>();
  return row?.email ?? null;
}

export type CodeCheck = { outcome: "signed-in"; email: string } | { outcome: "wrong" } | { outcome: "limited" };

// The code only works in the browser that asked for it, and a wrong guess counts only against that browser's codes.
export async function useLoginCode(env: Env, ip: string, email: string, code: string, browserHash: string | null): Promise<CodeCheck> {
  const now = Date.now();
  const attemptId = await env.DB.prepare(
    `INSERT INTO login_code_attempts (ip, attempted_at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM login_code_attempts WHERE ip = ?1 AND attempted_at > ?3) < ?4 RETURNING rowid AS id`,
  )
    .bind(ip, now, now - LOGIN_TOKEN_TTL_MS, WRONG_CODES_PER_IP)
    .first("id");
  if (attemptId === null) return { outcome: "limited" };

  // One batch, so guesses sent together are judged and counted one at a time.
  const [used] = await env.DB.batch<TokenEmail>([
    env.DB.prepare(
      "UPDATE login_tokens SET used_at = ? WHERE email = ? AND code = ? AND browser_hash = ? AND used_at IS NULL AND expires_at > ? AND code_attempts < ? RETURNING email",
    ).bind(now, email, code, browserHash, now, LOGIN_CODE_MAX_ATTEMPTS),
    env.DB.prepare("UPDATE login_tokens SET code_attempts = code_attempts + 1 WHERE email = ? AND browser_hash = ? AND used_at IS NULL AND expires_at > ?").bind(email, browserHash, now),
  ]);
  const verifiedEmail = used?.results[0]?.email;
  if (verifiedEmail === undefined) return { outcome: "wrong" };
  await env.DB.prepare("DELETE FROM login_code_attempts WHERE rowid = ?").bind(attemptId).run();
  return { outcome: "signed-in", email: verifiedEmail };
}

export async function createSession(env: Env, email: string): Promise<string> {
  const session = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hashToken(session), email, Date.now() + SESSION_TTL_S * 1000)
    .run();
  return session;
}

export async function deleteSession(env: Env, token: string): Promise<void> {
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hashToken(token)).run();
}
