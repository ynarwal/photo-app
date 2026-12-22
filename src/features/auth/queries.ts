import { hashToken, SESSION_TTL_S } from "../../core/host-session";
import { randomToken } from "../../core/event";
import type { LoginTokensRow } from "../../core/db-rows.generated";
import type { HostPasskey } from "./views";
import { parseAlgorithm, type NewPasskey, type StoredKey } from "./passkey";

type TokenEmail = Pick<LoginTokensRow, "email">;

export const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
const LOGIN_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const LOGIN_LIMIT_PER_EMAIL = 5;
const LOGIN_LIMIT_PER_IP = 20;
const LOGIN_CODE_MAX_ATTEMPTS = 5;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const CHALLENGE_LIMIT_PER_IP = 30;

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

export async function isOverChallengeLimit(env: Env, ip: string): Promise<boolean> {
  const live = await env.DB.prepare("SELECT COUNT(*) AS n FROM passkey_challenges WHERE ip = ? AND expires_at > ?").bind(ip, Date.now()).first("n");
  return Number(live) >= CHALLENGE_LIMIT_PER_IP;
}

type NewChallenge = { purpose: "sign-in"; challenge: string } | { purpose: "add"; challenge: string; email: string; userHandle: string };

export async function saveChallenge(env: Env, ip: string, asked: NewChallenge): Promise<void> {
  const now = Date.now();
  const [email, userHandle] = asked.purpose === "add" ? [asked.email, asked.userHandle] : [null, null];
  await env.DB.batch([
    env.DB.prepare("DELETE FROM passkey_challenges WHERE expires_at <= ?").bind(now),
    env.DB.prepare("INSERT INTO passkey_challenges (challenge, purpose, email, user_handle, ip, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(asked.challenge, asked.purpose, email, userHandle, ip, now + CHALLENGE_TTL_MS),
  ]);
}

export async function takeSignInChallenge(env: Env, challenge: string): Promise<boolean> {
  const row = await env.DB.prepare("DELETE FROM passkey_challenges WHERE challenge = ? AND purpose = 'sign-in' AND expires_at > ? RETURNING challenge")
    .bind(challenge, Date.now())
    .first();
  return row !== null;
}

// Answers the user handle the challenge was asked with.
export async function takeAddChallenge(env: Env, challenge: string, email: string): Promise<string | null> {
  const userHandle = await env.DB.prepare("DELETE FROM passkey_challenges WHERE challenge = ? AND purpose = 'add' AND email = ? AND expires_at > ? RETURNING user_handle")
    .bind(challenge, email, Date.now())
    .first("user_handle");
  return typeof userHandle === "string" ? userHandle : null;
}

function parseHostPasskey(row: Record<string, unknown>): HostPasskey[] {
  const { credential_id: credentialId, device, created_at: createdAt } = row;
  const isWhole = typeof credentialId === "string" && typeof device === "string" && typeof createdAt === "number";
  return isWhole ? [{ credentialId, device, createdAt }] : [];
}

export async function findPasskeys(env: Env, email: string): Promise<HostPasskey[]> {
  const rows = await env.DB.prepare("SELECT credential_id, device, created_at FROM passkeys WHERE email = ? ORDER BY created_at")
    .bind(email)
    .all();
  return rows.results.flatMap(parseHostPasskey);
}

// A person keeps one handle, so their password manager sees one account however many passkeys they add.
export async function findUserHandle(env: Env, email: string, rpId: string): Promise<string | null> {
  const userHandle = await env.DB.prepare("SELECT user_handle FROM passkeys WHERE email = ? AND rp_id = ? LIMIT 1").bind(email, rpId).first("user_handle");
  return typeof userHandle === "string" ? userHandle : null;
}

export async function findPasskey(env: Env, credentialId: string, rpId: string): Promise<(StoredKey & { email: string }) | null> {
  const row = await env.DB.prepare("SELECT email, public_key, algorithm FROM passkeys WHERE credential_id = ? AND rp_id = ?")
    .bind(credentialId, rpId)
    .first();
  const { email, public_key: publicKey } = row ?? {};
  const algorithm = parseAlgorithm(row?.algorithm);
  return typeof email === "string" && typeof publicKey === "string" && algorithm ? { email, publicKey, algorithm } : null;
}

type PasskeyOwner = { email: string; rpId: string; userHandle: string; device: string };

// False when the passkey is already saved, so nobody can take over another host's.
export async function savePasskey(env: Env, passkey: NewPasskey, owner: PasskeyOwner): Promise<boolean> {
  const saved = await env.DB.prepare(
    "INSERT INTO passkeys (credential_id, email, rp_id, user_handle, public_key, algorithm, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING credential_id",
  )
    .bind(passkey.credentialId, owner.email, owner.rpId, owner.userHandle, passkey.publicKey, passkey.algorithm, owner.device, Date.now())
    .first();
  return saved !== null;
}

export async function removePasskey(env: Env, credentialId: string, email: string): Promise<void> {
  await env.DB.prepare("DELETE FROM passkeys WHERE credential_id = ? AND email = ?").bind(credentialId, email).run();
}
