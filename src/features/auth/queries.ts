import { hashToken, SESSION_TTL_S } from "../../core/host-session";
import { randomToken } from "../../core/event";
import type { LoginTokensRow } from "../../core/db-rows.generated";

type TokenEmail = Pick<LoginTokensRow, "email">;

export const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
const LOGIN_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const LOGIN_LIMIT_PER_EMAIL = 5;
const LOGIN_LIMIT_PER_IP = 20;
const LOGIN_CODE_MAX_ATTEMPTS = 5;

export async function isOverSignInLimit(env: Env, ip: string, email: string, now: number): Promise<boolean> {
  const ipRecent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND attempted_at > ?")
    .bind(ip, now - LOGIN_LIMIT_WINDOW_MS)
    .first<{ n: number }>();
  // Tokens have no created_at; it is expires_at minus the token lifetime.
  const emailRecent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND expires_at > ?")
    .bind(email, now - LOGIN_LIMIT_WINDOW_MS + LOGIN_TOKEN_TTL_MS)
    .first<{ n: number }>();
  return ipRecent!.n >= LOGIN_LIMIT_PER_IP || emailRecent!.n >= LOGIN_LIMIT_PER_EMAIL;
}

export async function recordSignInAttempt(env: Env, ip: string, now: number): Promise<void> {
  await env.DB.prepare("INSERT INTO login_attempts (ip, attempted_at) VALUES (?, ?)").bind(ip, now).run();
}

export async function saveLoginToken(env: Env, token: string, email: string, code: string): Promise<void> {
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at, code) VALUES (?, ?, ?, ?)")
    .bind(await hashToken(token), email, Date.now() + LOGIN_TOKEN_TTL_MS, code)
    .run();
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

export async function useLoginCode(env: Env, email: string, code: string): Promise<string | null> {
  const now = Date.now();
  // One batch, so guesses sent together are judged and counted one at a time.
  const [used] = await env.DB.batch<TokenEmail>([
    env.DB.prepare("UPDATE login_tokens SET used_at = ? WHERE email = ? AND code = ? AND used_at IS NULL AND expires_at > ? AND code_attempts < ? RETURNING email")
      .bind(now, email, code, now, LOGIN_CODE_MAX_ATTEMPTS),
    env.DB.prepare("UPDATE login_tokens SET code_attempts = code_attempts + 1 WHERE email = ? AND used_at IS NULL AND expires_at > ?").bind(email, now),
  ]);
  return used?.results[0]?.email ?? null;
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
