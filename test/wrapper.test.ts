import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { NOT_FOUND_PAGE } from "../src/pages/not-found";
import { WRAPPERS } from "../src/core/layout";

const ORIGIN = "https://example.com";
const GUEST = "guest_name=Ann";
const ROSE = WRAPPERS.rose.fill;
const COBALT = WRAPPERS.cobalt.fill;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(suffix: string, wrapper?: string) {
  const email = `wrap-${suffix}@example.com`;
  const session = `s-wrap-${suffix}`;
  const token = [...suffix].map((c) => c.charCodeAt(0).toString(16)).join("").padEnd(32, "0");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(session), email, Date.now() + 3600_000).run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(email, "Garden party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  if (wrapper) await env.DB.prepare("UPDATE events SET wrapper = ? WHERE id = ?").bind(wrapper, row!.id).run();
  return { id: row!.id, token, host: `session=${session}` };
}

const get = (path: string, cookie = GUEST) => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } });

function pick(id: number, host: string, wrapper: string) {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/wrapper`, {
    method: "POST",
    headers: { cookie: host },
    body: new URLSearchParams({ wrapper }),
    redirect: "manual",
  });
}

async function wrapperOf(id: number) {
  return (await env.DB.prepare("SELECT wrapper FROM events WHERE id = ?").bind(id).first<{ wrapper: string }>())!.wrapper;
}

describe("event wrapper colour", () => {
  it("carries a rose event's colour to the guest page, name and password screens, slideshow, print kit and manifest", async () => {
    const { id, token, host } = await makeEvent("rose1", "rose");
    const page = await (await get(`/e/${token}`)).text();
    expect(page).toContain(`html:root { --wrapper-cobalt: ${ROSE}`);
    expect(page).toContain(`--wrapper-cobalt-deep: ${WRAPPERS.rose.deep}; }`);
    expect(page).toContain(`<meta name="theme-color" content="${ROSE}">`);
    expect(await (await get(`/e/${token}`, "")).text()).toContain(`html:root { --wrapper-cobalt: ${ROSE}`);
    expect(await (await get(`/e/${token}/slideshow`)).text()).toContain(`border-left: 8px solid ${ROSE}`);
    expect(await (await get(`/host/events/${id}/cards?layout=a4`, host)).text()).toContain(`background: ${ROSE}`);
    expect(await (await get(`/host/events/${id}/cards?layout=tent`, host)).text()).toContain(`color: ${ROSE}`);
    const manifest = (await (await get(`/e/${token}/manifest.webmanifest`, "")).json()) as { theme_color: string };
    expect(manifest.theme_color).toBe(ROSE);
  });

  it("colours the password screen and the waiting slideshow too", async () => {
    const { id, token } = await makeEvent("rose2", "rose");
    await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = 'y' WHERE id = ?").bind(id).run();
    expect(await (await get(`/e/${token}`)).text()).toContain(`html:root { --wrapper-cobalt: ${ROSE}`);
    await env.DB.prepare("UPDATE events SET password_hash = NULL, reveal_mode = 'never' WHERE id = ?").bind(id).run();
    expect(await (await get(`/e/${token}/slideshow`)).text()).toContain(`--wrapper: ${ROSE}`);
  });

  it("renders a new event exactly as before, in cobalt", async () => {
    const { token } = await makeEvent("cobalt1");
    const page = await (await get(`/e/${token}`)).text();
    expect(page).not.toContain("html:root");
    expect(page).toContain('content="#111214" media="(prefers-color-scheme: dark)"');
    const manifest = (await (await get(`/e/${token}/manifest.webmanifest`, "")).json()) as { theme_color: string };
    expect(manifest.theme_color).toBe("#111214");
    expect(await (await get("/")).text()).not.toContain(WRAPPERS.rose.fill);
  });

  it("lets the host pick a colour and refuses an unknown one", async () => {
    const { id, host } = await makeEvent("pick1");
    expect(await wrapperOf(id)).toBe("cobalt");
    const saved = await pick(id, host, "forest");
    expect(saved.status).toBe(303);
    expect(await wrapperOf(id)).toBe("forest");
    const refused = await pick(id, host, "hotpink");
    expect(refused.status).toBe(400);
    expect(await wrapperOf(id)).toBe("forest");
    const page = await (await get(`/host/events/${id}`, host)).text();
    expect(page).toContain('id="wrapper-name">Forest<');
    for (const { label } of Object.values(WRAPPERS)) expect(page).toContain(label);
  });

  it("never gives a revoked or unknown link a wrapper", async () => {
    const { id, token, host } = await makeEvent("rose3", "rose");
    const revoke = await exports.default.fetch(`${ORIGIN}/host/events/${id}/revoke`, { method: "POST", headers: { cookie: host }, redirect: "manual" });
    expect(revoke.status).toBe(303);
    const unknown = "f".repeat(32);
    for (const path of ["", "/slideshow", "/manifest.webmanifest"]) {
      const old = await get(`/e/${token}${path}`);
      const never = await get(`/e/${unknown}${path}`);
      expect(old.status).toBe(404);
      expect(await old.text()).toBe(await never.text());
    }
    const oldPage = await (await get(`/e/${token}`)).text();
    expect(oldPage).toBe(NOT_FOUND_PAGE);
    expect(oldPage).not.toContain(ROSE);
    expect(oldPage).not.toContain("html:root");
  });

  it("keeps rings and focus borders Print White on a dark Ink event", async () => {
    const { token } = await makeEvent("ink1", "ink");
    const page = await (await get(`/e/${token}`)).text();
    const dark = page.slice(page.indexOf("@media (prefers-color-scheme: dark) {\nhtml input:focus"));
    const focusRules = dark.slice(0, dark.indexOf("\n}"));
    expect(focusRules).toContain("input:focus");
    expect(focusRules).toContain('input[role="switch"]:focus-visible { outline-color: var(--print-white)');
    expect(focusRules).toContain("border-color: var(--print-white)");
    expect(focusRules).not.toContain(WRAPPERS.ink.fill);
    expect(focusRules).not.toContain("--wrapper");
  });

  it("falls back to cobalt for a value it does not know", async () => {
    const { token } = await makeEvent("odd1", "magenta");
    const page = await (await get(`/e/${token}`)).text();
    expect(page).not.toContain("html:root");
    expect(COBALT).toBe("#1f4fd8");
  });
});

describe("host page theme colour", () => {
  it("sets the browser top bar to Wrapper Cobalt on the host home, new event and event pages", async () => {
    const { id, host } = await makeEvent("hosttheme");
    const tag = `<meta name="theme-color" content="${COBALT}">`;
    for (const path of ["/host", "/host/new", `/host/events/${id}`]) {
      expect(await (await get(path, host)).text()).toContain(tag);
    }
  });
});
