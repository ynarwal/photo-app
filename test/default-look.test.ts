import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";
import { emailHostAtLimits } from "../src/features/plans/limits";
import { claimPhotoLimitEmail } from "../src/features/plans/photo-limit/queries";
import { SAMPLE_KINDS } from "../src/features/demo";
import { LANDING_DEMO_CSS } from "../src/pages/landing-demo-styles";
import { LANDING_CSS } from "../src/pages/landing-styles";
import { SHARED_CSS } from "../src/pages/styles";
import { notFoundPage } from "../src/pages/not-found";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "default-look@example.com";
const HOST = "session=s-default-look";
const COBALT = "#1f4fd8";
const BAND = /#1f4fd8|#163a9e|--wrapper|border-top: (4cqw|[346]px) solid/;
const ROSE = /#c2335f|#8f2347|rose/i;
const OLD_LOGO = "c0".repeat(16);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

type Event = { id: number; token: string };

async function signIn(email: string, session: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${session}`;
}

// A paid event whose host picked rose and added a logo while the app still offered both.
async function makeBrandedEvent(columns = "", email = HOST_EMAIL): Promise<Event> {
  await signIn(HOST_EMAIL, "s-default-look");
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, wrapper, logo) VALUES (?, 'Garden party', '2026-06-01', ?, ?, 'guests_25', 'rose', ?) RETURNING id",
  )
    .bind(email, token, Date.now(), OLD_LOGO)
    .first<number>("id");
  if (row === null) throw new Error("The event wasn't saved");
  if (columns) await env.DB.prepare(`UPDATE events SET ${columns} WHERE id = ?`).bind(row).run();
  await env.PHOTOS.put(`events/${row}/logo/${OLD_LOGO}`, PNG_BYTES, { httpMetadata: { contentType: "image/png" } });
  return { id: row, token };
}

function get(path: string, cookie = "guest_name=Ann") {
  return exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });
}

async function pageText(path: string, cookie?: string) {
  const response = await get(path, cookie);
  expect(response.status, path).toBe(200);
  return response.text();
}

function expectNeither(html: string, about: string) {
  expect(html, about).not.toMatch(ROSE);
  expect(html, about).not.toContain(OLD_LOGO);
  expect(html, about).not.toMatch(BAND);
}

const storedBranding = (id: number) => env.DB.prepare("SELECT wrapper, logo FROM events WHERE id = ?").bind(id).first();

afterEach(() => vi.restoreAllMocks());

describe("an event with a colour and logo from before", () => {
  it("has no coloured line and no logo on the event page, name form, photo book and password screen", async () => {
    const { id, token } = await makeBrandedEvent();
    const page = await pageText(`/e/${token}`);
    expect(page).toContain("Garden party");
    expect(page).toContain('<header id="top"><h1');
    expect(page).toContain('<meta name="theme-color" content="#0f0f0f" media="(prefers-color-scheme: dark)">');
    expectNeither(page, "event page");
    expectNeither(await pageText(`/e/${token}`, ""), "name form");
    expectNeither(await pageText(`/e/${token}/album`), "photo book");
    await env.DB.prepare("UPDATE events SET password_hash = 'x', password_salt = 'y' WHERE id = ?").bind(id).run();
    const locked = await get(`/e/${token}`);
    expect(locked.status).toBe(401);
    expectNeither(await locked.text(), "password screen");
  });

  it("installs under the app's own colour", async () => {
    const { token } = await makeBrandedEvent();
    expect(await (await get(`/e/${token}/manifest.webmanifest`)).json()).toMatchObject({ theme_color: "#0f0f0f" });
  });

  it("has no coloured line and no logo on the slideshow and on its waiting screen before the reveal", async () => {
    const { id, token } = await makeBrandedEvent();
    const slideshow = await pageText(`/e/${token}/slideshow`);
    expect(slideshow).toContain('<div id="join">');
    expect(slideshow).not.toContain('class="logo"');
    expectNeither(slideshow, "slideshow");
    await env.DB.prepare("UPDATE events SET reveal_mode = 'never' WHERE id = ?").bind(id).run();
    const waiting = await pageText(`/e/${token}/slideshow`);
    expect(waiting).toContain("The hosts are collecting everyone’s photos");
    expectNeither(waiting, "waiting screen");
  });

  it("has no stripe and no logo on every sheet of the print kit", async () => {
    const { id } = await makeBrandedEvent();
    for (const layout of ["a6", "tent", "a4"]) {
      const page = await pageText(`/host/events/${id}/cards?layout=${layout}`, HOST);
      expect(page, layout).not.toContain(".face::before");
      const sheet = page.slice(page.indexOf('<section class="sheet'), page.indexOf("</section>"));
      expect(sheet, layout).toContain("<h2>Garden party</h2>");
      expect(sheet, layout).not.toContain("logo");
      expect(sheet, layout).not.toContain('class="title"');
      expectNeither(page, layout);
    }
  });

  it("has a neutral tile in the host's list", async () => {
    await makeBrandedEvent();
    const list = await pageText("/host", HOST);
    expect(list).toContain('<span class="cover letter" aria-hidden="true">G</span>');
    expectNeither(list, "host's list");
  });

  it("offers no colour or logo to change, paid or free", async () => {
    for (const plan of ["guests_25", "free", "before_pricing"]) {
      const { id } = await makeBrandedEvent(`plan = '${plan}'`);
      for (const path of ["", "/guest-page", "/settings"]) {
        const page = await pageText(`/host/events/${id}${path}`, HOST);
        expect(page, `${plan} ${path}`).toContain("Garden party");
        expect(page, `${plan} ${path}`).not.toMatch(/>(Colour|Logo|Add a logo)</);
        expect(page, `${plan} ${path}`).not.toMatch(/type="file"|(wrapper|logo)-(sheet|change)/);
        expectNeither(page, `${plan} ${path}`);
      }
      const edit = await get(`/host/events/${id}/edit`, HOST);
      expect(edit.status).toBe(200);
      const parts = await edit.text();
      expect(parts, plan).toContain('id="edit-look"');
      expect(parts, plan).not.toMatch(/colour|logo|type="file"/i);
    }
  });

  it("is gone from a revoked link, which looks like one that never was", async () => {
    const { id, token } = await makeBrandedEvent();
    const revoke = await exports.default.fetch(`${ORIGIN}/host/events/${id}/revoke`, { method: "POST", headers: { cookie: HOST }, redirect: "manual" });
    expect(revoke.status).toBe(303);
    for (const path of ["", "/slideshow", "/manifest.webmanifest"]) {
      const old = await get(`/e/${token}${path}`);
      expect(old.status, path).toBe(404);
      expect(await old.text(), path).toBe(await (await get(`/e/${"f".repeat(32)}${path}`)).text());
    }
    expect(await (await get(`/e/${token}`)).text()).toBe(notFoundPage());
  });

  it("sends limit emails with no line and no logo", async () => {
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    const { id } = await makeBrandedEvent();
    const addGuest = env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)");
    await env.DB.batch(Array.from({ length: 26 }, (_, i) => addGuest.bind(id, `limit-${i}`, Date.now())));
    await emailHostAtLimits(env, id);
    expect(sent).toHaveBeenCalledTimes(1);
    const mail: { html: string } = JSON.parse(String(sent.mock.calls[0]?.[1]?.body));
    expect(mail.html).toContain('border:1px solid #e4e4e4;border-radius:3px;"><tr><td style="padding:24px 24px 0 24px;');
    expect(mail.html).toContain(">Garden party</td>");
    expect(mail.html).not.toContain(COBALT);
    expectNeither(mail.html, "limit email");
    expect(await claimPhotoLimitEmail(env, id, "guests_25", 0)).toEqual({ id, name: "Garden party", plan: "guests_25", site_id: null, site_origin: null, site_theme: null });
  });

  it("loses its old logo file with everything else when it expires", async () => {
    const { id } = await makeBrandedEvent("expires_at = 1");
    const kept = await makeBrandedEvent();
    await env.PHOTOS.put(`events/${id}/p/original`, "x");
    await runExpiry(env);
    expect(await storedBranding(id)).toBeNull();
    expect((await env.PHOTOS.list({ prefix: `events/${id}/` })).objects).toEqual([]);
    expect(await env.PHOTOS.head(`events/${kept.id}/logo/${OLD_LOGO}`)).not.toBeNull();
  });
});

describe("the routes that saved a colour and logo", () => {
  const post = (path: string, body: FormData | URLSearchParams, cookie: string) => exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie }, body, redirect: "manual" });
  const logoForm = () => {
    const form = new FormData();
    form.append("logo", new File([PNG_BYTES], "logo.png", { type: "image/png" }));
    return form;
  };

  it("answer 404 to the host of a paid event, and leave what is stored alone", async () => {
    const { id, token } = await makeBrandedEvent();
    expect((await get(`/host/events/${id}`, HOST)).status).toBe(200);
    expect((await post(`/host/events/${id}/wrapper`, new URLSearchParams({ wrapper: "plum" }), HOST)).status).toBe(404);
    expect((await post(`/host/events/${id}/logo`, logoForm(), HOST)).status).toBe(404);
    expect((await post(`/host/events/${id}/logo/remove`, new FormData(), HOST)).status).toBe(404);
    expect((await get(`/e/${token}/logo/${OLD_LOGO}`, HOST)).status).toBe(404);
    expect(await storedBranding(id)).toEqual({ wrapper: "rose", logo: OLD_LOGO });
  });

  it("answer 404 to a host with a pack, whose saved colour and logo are neither shown nor put on an event", async () => {
    const email = "default-look-pack@example.com";
    const host = await signIn(email, "s-default-look-pack");
    const packLogo = "b7".repeat(16);
    await env.PHOTOS.put(`brands/${packLogo}`, PNG_BYTES, { httpMetadata: { contentType: "image/png" } });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO host_brands (email, logo, wrapper) VALUES (?, ?, 'rose')").bind(email, packLogo),
      env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_default_look', 1, ?, 'guests_250', 0)").bind(email),
    ]);
    const packs = await pageText("/host/packs", host);
    expect(packs).toContain("prepaid events left");
    expect(packs).not.toMatch(/logo|colour|rose/i);
    expect((await get(`/host/packs/logo/${packLogo}`, host)).status).toBe(404);
    expect((await post("/host/packs/logo", logoForm(), host)).status).toBe(404);
    expect((await post("/host/packs/logo/remove", new FormData(), host)).status).toBe(404);
    expect((await post("/host/packs/colour", new URLSearchParams({ colour: "plum" }), host)).status).toBe(404);

    const { id } = await makeBrandedEvent("plan = 'free', wrapper = 'cobalt', logo = NULL", email);
    const used = await post(`/host/events/${id}/use-prepaid`, new URLSearchParams({ tier: "guests_250" }), host);
    expect(used.status).toBe(303);
    expect(await env.DB.prepare("SELECT plan, wrapper, logo FROM events WHERE id = ?").bind(id).first()).toEqual({ plan: "guests_250", wrapper: "cobalt", logo: null });
    expect(await env.DB.prepare("SELECT logo, wrapper FROM host_brands WHERE email = ?").bind(email).first()).toEqual({ logo: packLogo, wrapper: "rose" });
    expect(await env.PHOTOS.head(`brands/${packLogo}`)).not.toBeNull();
  });
});

describe("what we promise", () => {
  it("says nothing about a colour or logo of your own on any sales page", async () => {
    const kinds = ["/birthdays", "/conferences", "/races", "/street-parties", "/trips", "/work-events"];
    for (const path of ["/", ...kinds, "/pricing", "/gift", "/terms"]) {
      const words = (await pageText(path)).replace(/<style>.*?<\/style>|<[^>]*>/gs, " ");
      expect(words, path).not.toMatch(/your (own )?(colour|logo)|our logo|branding|band colour/i);
    }
  });

  it("offers a company its own look only in the company section of the organisers page, apart from packs", async () => {
    const page = await pageText("/organisers");
    const section = (name: string) => {
      const start = page.indexOf(`<section class="${name} `);
      expect(start, name).toBeGreaterThan(0);
      return page.slice(start, page.indexOf("</section>", start) + "</section>".length);
    };
    const company = section("company");
    expect(company).toContain("A pack bought without this keeps the everyone.camera name and look.");
    const rest = page.replace(company, "").replace(/<style>.*?<\/style>|<[^>]*>/gs, " ");
    expect(rest).toContain("Buy more events");
    expect(rest).not.toMatch(/your ([\w’]+ )?(colour|logo|name|web address)|our logo|branding|band colour/i);
  });

  it("lists what a free event's upgrade gets, without branding", async () => {
    const { id } = await makeBrandedEvent("plan = 'free'");
    const page = await pageText(`/host/events/${id}`, HOST);
    expect(page).toContain("the slideshow, the guestbook, host controls, and a year before it expires.");
    expect(page).not.toContain("branding");
  });

  it("tells hosts that a logo and colour saved before are still held but unused", async () => {
    expect((await pageText("/privacy")).replace(/\s+/g, " ")).toContain("If they saved a logo and colour while the app offered that, we still have them but no longer use them.");
  });

  it("shows every sample event's slideshow with no coloured line", async () => {
    for (const kind of SAMPLE_KINDS) {
      const path = kind === "wedding" ? "/e/demo/slideshow" : `/e/demo/${kind}/slideshow`;
      const page = await pageText(path);
      expect(page, kind).toContain('<div id="join">');
      expect(page, kind).not.toMatch(BAND);
    }
  });
});

it("has no coloured line in the shared stylesheet or the landing page's pictures of the app", () => {
  expect(SHARED_CSS).toContain("body.event #top {");
  expect(SHARED_CSS).not.toMatch(BAND);
  expect(LANDING_DEMO_CSS).toContain(".landing .evt {");
  expect(LANDING_CSS).not.toMatch(BAND);
  expect(LANDING_DEMO_CSS).not.toMatch(BAND);
});

it("sets the browser's top bar to the app's own ground on the host's pages", async () => {
  const { id } = await makeBrandedEvent();
  for (const path of ["/host", "/host/new", `/host/events/${id}`]) {
    expect(await pageText(path, HOST), path).toContain('<meta name="theme-color" content="#0f0f0f">');
  }
});
