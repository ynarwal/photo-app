import type { MiddlewareHandler } from "hono";
import { sessionEmail } from "../../core/host-session";
import { notFound } from "../../core/html";

declare const ADMIN: unique symbol;

export type Admin = { readonly [ADMIN]: true; readonly email: string };

export type AdminEnv = { Bindings: Env; Variables: { admin: Admin } };

function adminEmails(env: Env): string[] {
  const listed = (env.ADMIN_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase());
  return listed.filter((email) => email !== "");
}

// The only place that builds an Admin. To anyone else signed in, and to everyone when no admin is set, /admin doesn't exist.
export function adminGate(): MiddlewareHandler<AdminEnv> {
  return async (c, next) => {
    const url = new URL(c.req.url);
    // Hono also routes HEAD and percent-decoded paths here, which no admin route answers.
    const isHead = c.req.method === "HEAD";
    const wasEncoded = c.req.path !== url.pathname;
    const admins = adminEmails(c.env);
    if (isHead || wasEncoded || admins.length === 0) return notFound();
    const email = await sessionEmail(c.req.raw, c.env);
    if (email === null) {
      const next = c.req.method === "GET" ? `?next=${encodeURIComponent(url.pathname)}` : "";
      return Response.redirect(new URL(`/login${next}`, url).href, 302);
    }
    if (!admins.includes(email)) return notFound();
    c.set("admin", { email } as Admin);
    return next();
  };
}
