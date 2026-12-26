import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { clientScriptUrl } from "../src/core/client-scripts";
import { SAMPLE_PHOTOS } from "../src/features/demo";
import { answerAsk, sentJson } from "../src/features/demo/client/_sample-answers";
import { createSampleEvent } from "../src/features/demo/client/_sample-event";
import { COMMENT_MAX } from "../src/features/photo-actions";

const ORIGIN = "https://example.com";
const FIRST = SAMPLE_PHOTOS[0]!;

function get(path: string, init?: RequestInit) {
  return exports.default.fetch(`${ORIGIN}${path}`, { redirect: "manual", ...init });
}

async function photoCountInDb() {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM photos").first<{ n: number }>())!.n;
}

describe("the sample event", () => {
  it("ends the grid with a Create an event row that opens sign-in", async () => {
    const page = await (await get("/demo")).text();
    const end = page.indexOf('id="demo-end"');
    expect(end).toBeGreaterThan(page.indexOf('id="grid"'));
    expect(end).toBeLessThan(page.indexOf('id="grid-end"'));
    expect(page).toContain("That’s the sample. Your event looks like this.");
    expect(page).toContain('<a class="button" href="/login?next=/host/new">Create an event</a>');
  });

  it("shows Sample event in the band’s date line instead of a date", async () => {
    const page = await (await get("/demo")).text();
    expect(page).toMatch(/<p id="dateline">\s*Sample event/);
  });

  it("renders the real guest page with every sample photo, its albums and the sample note", async () => {
    const res = await get("/demo");
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("<h1>Maya &#38; Theo’s wedding</h1>");
    expect(page).toContain(`aria-label="${SAMPLE_PHOTOS.length} photos"`);
    for (const photo of SAMPLE_PHOTOS) expect(page).toContain(`/e/demo/photos/${photo.id}/thumb`);
    expect(page).toContain('id="add" aria-label="Add photos"');
    expect(page).toContain(">Ceremony</button>");
    expect(page).toContain(">Highlights</button>");
    expect(page).toContain("This is a sample event with made-up guests.");
    expect(page).toContain('<meta name="robots" content="noindex">');
  });

  it("uses the real shutter and picker, and runs the guest page's scripts only after the one that keeps everything in the page", async () => {
    const page = await (await get("/demo")).text();
    expect(page).toContain('<input type="file" id="pick" accept="image/*"');
    expect(page).not.toContain('id="demo-sheet"');
    const scripts = [...page.matchAll(/<script type="module" src="([^"]+)"/g)].map((match) => match[1]);
    expect(scripts.filter((src) => /\/(?:sample|guest|viewer|upload)\./.test(src!))).toEqual([clientScriptUrl("sample")]);
    const config = /id="sample-config"[^>]* data-config="([^"]*)"/.exec(page)?.[1] ?? "";
    for (const name of ["guest", "viewer", "upload"]) expect(config).toContain(clientScriptUrl(name));
  });

  it("has already started, so anyone can try adding a photo", async () => {
    const page = await (await get("/demo")).text();
    expect(page).toMatch(/<button[^>]* id="add"[^>]*>/);
    expect(page).not.toMatch(/<button[^>]* id="add"[^>]* hidden/);
    expect(page).not.toContain('id="before-start"');
  });

  it("never asks for an email or offers to keep the sample on a phone", async () => {
    const page = await (await get("/demo")).text();
    for (const id of ["digest", "install-sheet", "invite-someone"]) expect(page, id).not.toContain(`id="${id}"`);
  });

  it("leaves a real event's page without the sample's script, and still offers it the emails and the home screen", async () => {
    const token = "5a".repeat(16);
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES ('h@example.com', 'Real', date('now'), ?, 0, 9999999999999)").bind(token).run();
    const page = await (await get(`/e/${token}`)).text();
    const scripts = [...page.matchAll(/<script type="module" src="([^"]+)"/g)].map((match) => match[1]);
    expect(scripts).toEqual(expect.arrayContaining(["guest", "viewer", "upload"].map(clientScriptUrl)));
    expect(page).not.toContain(clientScriptUrl("sample"));
    expect(page).not.toContain("sample-config");
    for (const id of ["digest", "install-sheet"]) expect(page, id).toContain(`id="${id}"`);
  });

  it("sends a copied photo link on to the sample it came from", async () => {
    for (const [path, page] of [["/e/demo", "/demo"], ["/e/demo/trip", "/demo?kind=trip"]] as const) {
      const res = await get(path);
      expect(res.status, path).toBe(302);
      expect(res.headers.get("location")).toBe(page);
    }
    expect((await get("/e/demo/funeral")).status).toBe(404);
  });

  it("sends a signed-in host from the sample straight to a new event", async () => {
    const token = "demo-host-token";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, "demo@example.com", Date.now() + 3600_000).run();
    const page = await (await get("/demo", { headers: { cookie: `session=${token}` } })).text();
    expect(page).toContain('href="/host/new">Create an event</a>');
  });

  it("sorts and filters the sample on the server", async () => {
    const liked = await (await get("/demo?sort=liked")).text();
    const mostLiked = [...SAMPLE_PHOTOS].sort((a, b) => b.likes - a.likes)[0]!;
    expect(/class="open" data-id="([^"]+)"/.exec(liked)![1]).toBe(mostLiked.id);
    const oldest = await (await get("/demo?sort=oldest")).text();
    expect(/class="open" data-id="([^"]+)"/.exec(oldest)![1]).toBe(SAMPLE_PHOTOS.at(-1)!.id);
    const byLeo = await (await get("/demo?by=Leo")).text();
    const leo = SAMPLE_PHOTOS.filter((p) => p.guest === "Leo");
    expect([...byLeo.matchAll(/class="open" data-id/g)]).toHaveLength(leo.length);
    const mine = await (await get("/demo?mine=1")).text();
    expect(mine).not.toContain('class="open" data-id');
    const fragment = await get("/demo?fragment=1");
    expect(fragment.status).toBe(200);
    expect(await fragment.text()).not.toContain("<html");
  });

  it("serves generated SVG photos with no outside references", async () => {
    for (const kind of ["thumb", "display", "original"]) {
      const res = await get(`/e/demo/photos/${FIRST.id}/${kind}`);
      expect(res.status, kind).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/svg+xml");
      expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
      const svg = await res.text();
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(svg).not.toMatch(/href=|https:/);
    }
    const download = await get(`/e/demo/photos/${FIRST.id}/original?download=1`);
    expect(download.headers.get("content-disposition")).toContain("attachment");
  });

  it("lists likes and comments, and refuses to be sent any", async () => {
    const before = await photoCountInDb();
    const likers = (await (await get(`/e/demo/photos/${FIRST.id}/like`)).json()) as { names: string[] };
    expect(likers.names).toHaveLength(FIRST.likes);
    const comments = (await (await get(`/e/demo/photos/${FIRST.id}/comments`)).json()) as { comments: unknown[] };
    expect(comments.comments).toHaveLength(FIRST.comments.length);
    expect((await get(`/e/demo/photos/${FIRST.id}/like`, { method: "POST" })).status).toBe(404);
    expect((await get(`/e/demo/photos/${FIRST.id}/like`, { method: "DELETE" })).status).toBe(404);
    const posted = await get(`/e/demo/photos/${FIRST.id}/comments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: " Lovely " }) });
    expect(posted.status).toBe(404);
    expect(await posted.text()).not.toContain("Lovely");
    const after = (await (await get(`/e/demo/photos/${FIRST.id}/comments`)).json()) as { comments: unknown[] };
    expect(after.comments).toHaveLength(FIRST.comments.length);
    expect(await photoCountInDb()).toBe(before);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE body = 'Lovely'").first()).toEqual({ n: 0 });
  });

  it("zips the sample photos and refuses uploads", async () => {
    const zip = await get("/e/demo/photos.zip");
    expect(zip.headers.get("content-type")).toBe("application/zip");
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    expect([...text.matchAll(/PK\x03\x04/g)]).toHaveLength(SAMPLE_PHOTOS.length);
    const one = new TextDecoder().decode(await (await get(`/e/demo/photos.zip?ids=${FIRST.id}`)).arrayBuffer());
    expect([...one.matchAll(/PK\x03\x04/g)]).toHaveLength(1);
    expect((await get("/e/demo/photos", { method: "POST" })).status).toBe(404);
    const name = await get("/e/demo/name", { method: "POST", body: new URLSearchParams({ name: "Zed" }) });
    expect(name.status).toBe(303);
    expect(name.headers.get("set-cookie")).toBeNull();
  });
});

describe("the landing page", () => {
  it("lets a visitor open the sample event from the hero and, without scripts, from the table of photos", async () => {
    const page = await (await get("/")).text();
    expect(page).toContain('<a class="cta ghost" href="/demo">Try the sample</a>');
    expect(page).toContain('<noscript><a class="table-link" href="/demo" aria-label="Open the sample event"></a></noscript>');
    expect([...page.matchAll(/<div class="snap"[^>]*><span><img src="\/e\/demo\/photos\/[0-9a-f-]{36}\/thumb" alt="">/g)]).toHaveLength(24);
  });

  it("fades sections in only through a script that skips reduced motion", async () => {
    const page = await (await get("/")).text();
    expect(page).toContain("IntersectionObserver");
    expect(page).toContain('matchMedia("(prefers-reduced-motion: reduce)").matches) return;\nif (!("IntersectionObserver"');
    expect(page).not.toContain('<section class="how fade"');
  });

  it("makes only the claims that are true today", async () => {
    const page = await (await get("/")).text();
    expect(page).toContain(`<p class="lead">Make a page for your wedding, party or trip, and guests add photos from their phones by scanning a code, with no app to install.</p>`);
    expect(page).not.toContain('class="promises"');
    expect(await (await get("/pricing")).text()).toContain("Each photo can be up to 25 MB, and each video up to 100 MB and 30 seconds.");
    expect(page).toContain("Nothing is sent to analytics or ad services.");
    expect(page).toContain("A free event and its photos are deleted 30 days after its last day, and a paid event after 90 days.");
    expect(page).toContain("Yes, on a paid event: guests can add clips of up to 30 seconds from their camera roll, next to their photos. A free event takes photos only.");
    for (const shipped of ["guestbook", "print kit"]) {
      expect(page.toLowerCase()).toContain(shipped);
    }
    const pricing = (await (await get("/pricing")).text()).toLowerCase();
    for (const shipped of ["photo challenges", "surprise reveal"]) expect(pricing).toContain(shipped);
    const aboutVideos = ["does it take videos?", "yes, on a paid event: guests can add clips of up to 30 seconds", "each video up to 100 mb and 30 seconds", "with a video counting as 10"];
    const rest = aboutVideos.reduce((text, words) => text.replaceAll(words, ""), page.toLowerCase());
    for (const unshipped of ["video", "rating", "testimonial"]) {
      expect(rest).not.toContain(unshipped);
    }
  });
});

it("refuses a comment on the sample that is too long or isn't one", async () => {
  const comment = async (body: string) => {
    const event = createSampleEvent({ eventName: "Sample", guest: "You", commentMax: COMMENT_MAX });
    event.learn(FIRST.id, { likes: 0, comments: 0 });
    const page = { event, grid: String, tiles: String, forget: () => {} };
    const askServer = () => Promise.reject(new Error("The comment left the page"));
    return (await answerAsk({ ask: { kind: "add-comment", id: FIRST.id }, sent: sentJson(body), askServer }, page)).status;
  };
  expect(await comment(JSON.stringify({ body: "x".repeat(500) }))).toBe(201);
  expect(await comment(JSON.stringify({ body: "x".repeat(501) }))).toBe(400);
  for (const body of ["{not json", "null", JSON.stringify({ body: 5 })]) expect(await comment(body), body).toBe(400);
});
