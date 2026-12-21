import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const OWNER = "gate-owner@example.com";
const MISSING_ID = 987654321;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string) {
  const token = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeEvent() {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Gate party', '2026-06-01', ?, ?) RETURNING id",
  )
    .bind(OWNER, crypto.randomUUID().replace(/-/g, ""), Date.now())
    .first<{ id: number }>();
  return row!.id;
}

function call(method: string, path: string, cookie = "") {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, redirect: "manual", headers: cookie ? { cookie } : {} });
}

const PAGES = ["", "/cover-photos"];
const ACTIONS = ["/details", "/welcome", "/checklist", "/just-me", "/approval", "/download-link", "/password", "/faces", "/revoke"];

const encode = (text: string) => [...text].map((ch) => `%${ch.charCodeAt(0).toString(16)}`).join("");

describe("the host event gate", () => {
  it("404s a page and sends a form to sign in when there is no session", async () => {
    const id = await makeEvent();
    for (const page of PAGES) {
      expect((await call("GET", `/host/events/${id}${page}`)).status, page).toBe(404);
    }
    for (const action of ACTIONS) {
      const res = await call("POST", `/host/events/${id}${action}`);
      expect(res.status, action).toBe(302);
      expect(res.headers.get("location"), action).toBe(`${ORIGIN}/login`);
    }
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    for (const [method, suffix] of [...PAGES.map((page) => ["GET", page]), ...ACTIONS.map((action) => ["POST", action])]) {
      expect((await call(method!, `/host/events/${id}${suffix}`, other)).status, `${method} ${suffix}`).toBe(404);
      expect((await call(method!, `/host/events/${MISSING_ID}${suffix}`, owner)).status, `${method} ${suffix}`).toBe(404);
    }
  });

  it("gives the owner the page and the cover photos", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    const page = await call("GET", `/host/events/${id}`, owner);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Gate party");
    const covers = await call("GET", `/host/events/${id}/cover-photos`, owner);
    expect(await covers.json()).toEqual({ ids: [], more: false });
  });

  it("404s HEAD, a trailing slash and the wrong method before looking at the session", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const page of PAGES) {
        const res = await call("HEAD", `/host/events/${id}${page}`, cookie);
        expect(res.status, `HEAD ${page}`).toBe(404);
        expect(await res.text(), `HEAD ${page}`).toBe("");
      }
      expect((await call("GET", `/host/events/${id}/`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/details/`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/cover-photos`, cookie)).status).toBe(404);
      expect((await call("GET", `/host/events/${id}/details`, cookie)).status).toBe(404);
      expect((await call("PUT", `/host/events/${id}/faces`, cookie)).status).toBe(404);
    }
  });

  it("404s a percent-encoded path, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      expect((await call("GET", `/host/events/${encode(String(id))}`, cookie)).status).toBe(404);
      expect((await call("GET", `/host/events/${id}/cover-${encode("photos")}`, cookie)).status).toBe(404);
      for (const action of ACTIONS) {
        const encoded = `/${encode(action.slice(1))}`;
        expect((await call("POST", `/host/events/${id}${encoded}`, cookie)).status, encoded).toBe(404);
        expect((await call("POST", `/host/events/${encode(String(id))}${action}`, cookie)).status, action).toBe(404);
      }
    }
  });

  it("404s an id that isn't digits", async () => {
    const owner = await signIn(OWNER);
    expect((await call("GET", "/host/events/abc", owner)).status).toBe(404);
    expect((await call("POST", "/host/events/-1/faces", owner)).status).toBe(404);
  });
});

const KIT_PAGES = ["/cards", "/qr.svg"];
const KIT_ACTIONS = ["/kit-line"];

describe("the print kit behind the host event gate", () => {
  it("404s a page and sends a form to sign in when there is no session", async () => {
    const id = await makeEvent();
    for (const page of KIT_PAGES) {
      expect((await call("GET", `/host/events/${id}${page}`)).status, page).toBe(404);
    }
    for (const action of KIT_ACTIONS) {
      const res = await call("POST", `/host/events/${id}${action}`);
      expect(res.status, action).toBe(302);
      expect(res.headers.get("location"), action).toBe(`${ORIGIN}/login`);
    }
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    for (const [method, suffix] of [...KIT_PAGES.map((page) => ["GET", page]), ...KIT_ACTIONS.map((action) => ["POST", action])]) {
      expect((await call(method!, `/host/events/${id}${suffix}`, other)).status, `${method} ${suffix}`).toBe(404);
      expect((await call(method!, `/host/events/${MISSING_ID}${suffix}`, owner)).status, `${method} ${suffix}`).toBe(404);
    }
  });

  it("gives the owner the cards, the QR file and the saved line", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    expect((await call("GET", `/host/events/${id}/cards`, owner)).status).toBe(200);
    expect((await call("GET", `/host/events/${id}/qr.svg`, owner)).headers.get("content-type")).toBe("image/svg+xml");
    const saved = await exports.default.fetch(`${ORIGIN}/host/events/${id}/kit-line`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: owner, "content-type": "application/x-www-form-urlencoded" },
      body: "line=Scan+me",
    });
    expect(saved.status).toBe(303);
    expect(saved.headers.get("location")).toBe(`/host/events/${id}/cards?layout=a6`);
  });

  it("404s HEAD, a trailing slash, a look-alike file name and the wrong method", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const page of KIT_PAGES) {
        const res = await call("HEAD", `/host/events/${id}${page}`, cookie);
        expect(res.status, `HEAD ${page}`).toBe(404);
        expect(await res.text(), `HEAD ${page}`).toBe("");
        expect((await call("GET", `/host/events/${id}${page}/`, cookie)).status, `${page}/`).toBe(404);
        expect((await call("POST", `/host/events/${id}${page}`, cookie)).status, `POST ${page}`).toBe(404);
      }
      expect((await call("GET", `/host/events/${id}/qrXsvg`, cookie)).status).toBe(404);
      expect((await call("GET", `/host/events/${id}/kit-line`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/kit-line/`, cookie)).status).toBe(404);
      expect((await call("PUT", `/host/events/${id}/kit-line`, cookie)).status).toBe(404);
    }
  });

  it("404s a percent-encoded path, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const [method, suffix] of [...KIT_PAGES.map((page) => ["GET", page]), ...KIT_ACTIONS.map((action) => ["POST", action])]) {
        const encoded = `/${encode(suffix!.slice(1))}`;
        expect((await call(method!, `/host/events/${id}${encoded}`, cookie)).status, encoded).toBe(404);
        expect((await call(method!, `/host/events/${encode(String(id))}${suffix}`, cookie)).status, suffix).toBe(404);
      }
    }
  });

  it("404s an id that isn't digits", async () => {
    const owner = await signIn(OWNER);
    expect((await call("GET", "/host/events/abc/cards", owner)).status).toBe(404);
    expect((await call("GET", "/host/events/-1/qr.svg", owner)).status).toBe(404);
    expect((await call("POST", "/host/events/abc/kit-line", owner)).status).toBe(404);
  });
});

const PHOTO = "bbbbbbbb-0000-0000-0000-000000000001";
const REVIEW_ACTIONS = [
  "/review/all/approve",
  `/review/${PHOTO}/approve`,
  `/review/${PHOTO}/delete`,
  `/reports/${PHOTO}/keep`,
  `/reports/${PHOTO}/delete`,
];

describe("photo review behind the host event gate", () => {
  it("sends a form to sign in when there is no session", async () => {
    const id = await makeEvent();
    for (const action of REVIEW_ACTIONS) {
      const res = await call("POST", `/host/events/${id}${action}`);
      expect(res.status, action).toBe(302);
      expect(res.headers.get("location"), action).toBe(`${ORIGIN}/login`);
    }
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    for (const action of REVIEW_ACTIONS) {
      expect((await call("POST", `/host/events/${id}${action}`, other)).status, action).toBe(404);
      expect((await call("POST", `/host/events/${MISSING_ID}${action}`, owner)).status, action).toBe(404);
    }
  });

  it("sends the owner back to the event page when there is nothing to change", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    const approved = await call("POST", `/host/events/${id}/review/all/approve`, owner);
    expect(approved.status).toBe(303);
    expect(approved.headers.get("location")).toBe(`/host/events/${id}`);
    for (const action of REVIEW_ACTIONS.slice(1)) {
      expect((await call("POST", `/host/events/${id}${action}`, owner)).status, action).toBe(404);
    }
    expect((await call("POST", `/host/events/${id}/review/all/delete`, owner)).status).toBe(404);
  });

  it("404s HEAD, GET, a trailing slash, other methods and paths that don't match, before looking at the session", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const action of REVIEW_ACTIONS) {
        for (const method of ["HEAD", "GET", "PUT"]) {
          expect((await call(method, `/host/events/${id}${action}`, cookie)).status, `${method} ${action}`).toBe(404);
        }
        expect((await call("POST", `/host/events/${id}${action}/`, cookie)).status, `${action}/`).toBe(404);
      }
      expect((await call("POST", `/host/events/${id}/review/${PHOTO}/keep`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/review/not-a-photo/approve`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/reports/all/keep`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/reports/${PHOTO}/approve`, cookie)).status).toBe(404);
    }
  });

  it("404s a percent-encoded path, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const action of REVIEW_ACTIONS) {
        const encoded = `/${encode(action.slice(1))}`;
        expect((await call("POST", `/host/events/${id}${encoded}`, cookie)).status, encoded).toBe(404);
        expect((await call("POST", `/host/events/${encode(String(id))}${action}`, cookie)).status, action).toBe(404);
      }
    }
  });

  it("404s an id that isn't digits", async () => {
    const owner = await signIn(OWNER);
    expect((await call("POST", "/host/events/abc/review/all/approve", owner)).status).toBe(404);
    expect((await call("POST", `/host/events/-1/reports/${PHOTO}/keep`, owner)).status).toBe(404);
  });
});

const CHALLENGE_ACTIONS = ["/challenges", "/challenges/1/up", "/challenges/1/down", "/challenges/1/remove"];

describe("the photo challenge routes behind the host event gate", () => {
  it("sends a form to sign in when there is no session", async () => {
    const id = await makeEvent();
    for (const action of CHALLENGE_ACTIONS) {
      const res = await call("POST", `/host/events/${id}${action}`);
      expect(res.status, action).toBe(302);
      expect(res.headers.get("location"), action).toBe(`${ORIGIN}/login`);
    }
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    for (const action of CHALLENGE_ACTIONS) {
      expect((await call("POST", `/host/events/${id}${action}`, other)).status, action).toBe(404);
      expect((await call("POST", `/host/events/${MISSING_ID}${action}`, owner)).status, action).toBe(404);
    }
  });

  it("lets the owner add a prompt and 404s a challenge that isn't there", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    const added = await exports.default.fetch(`${ORIGIN}/host/events/${id}/challenges?from=guest-page`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: owner, "content-type": "application/x-www-form-urlencoded" },
      body: "name=The+cake",
    });
    expect(added.status).toBe(303);
    expect(added.headers.get("location")).toBe(`/host/events/${id}/guest-page`);
    for (const action of ["up", "down", "remove"]) {
      expect((await call("POST", `/host/events/${id}/challenges/987654321/${action}`, owner)).status, action).toBe(404);
    }
  });

  it("404s a wrong action word and an id that isn't digits, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const suffix of ["/challenges/1/sideways", "/challenges/1/UP", "/challenges/abc/up", "/challenges/-1/remove", "/challenges/1/", "/challenges/1"]) {
        expect((await call("POST", `/host/events/${id}${suffix}`, cookie)).status, suffix).toBe(404);
      }
    }
  });

  it("404s HEAD, GET, a trailing slash and the wrong method", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const action of CHALLENGE_ACTIONS) {
        expect((await call("HEAD", `/host/events/${id}${action}`, cookie)).status, `HEAD ${action}`).toBe(404);
        expect((await call("GET", `/host/events/${id}${action}`, cookie)).status, `GET ${action}`).toBe(404);
        expect((await call("PUT", `/host/events/${id}${action}`, cookie)).status, `PUT ${action}`).toBe(404);
        expect((await call("POST", `/host/events/${id}${action}/`, cookie)).status, `${action}/`).toBe(404);
      }
    }
  });

  it("404s a percent-encoded path, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const action of CHALLENGE_ACTIONS) {
        const encoded = `/${encode(action.slice(1))}`;
        expect((await call("POST", `/host/events/${id}${encoded}`, cookie)).status, encoded).toBe(404);
        expect((await call("POST", `/host/events/${encode(String(id))}${action}`, cookie)).status, action).toBe(404);
      }
    }
  });

  it("404s an id that isn't digits", async () => {
    const owner = await signIn(OWNER);
    for (const action of CHALLENGE_ACTIONS) {
      expect((await call("POST", `/host/events/abc${action}`, owner)).status, action).toBe(404);
    }
  });
});

function postForm(path: string, cookie: string, body: string) {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body,
  });
}

describe("the reveal setting behind the host event gate", () => {
  it("sends a form to sign in when there is no session", async () => {
    const id = await makeEvent();
    const res = await call("POST", `/host/events/${id}/reveal`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login`);
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    expect((await postForm(`/host/events/${id}/reveal`, other, "reveal=now")).status).toBe(404);
    expect((await postForm(`/host/events/${MISSING_ID}/reveal`, owner, "reveal=now")).status).toBe(404);
  });

  it("saves the owner's choice and sends them back to the event, or refuses a form it can't read", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    const saved = await postForm(`/host/events/${id}/reveal`, owner, "reveal=now");
    expect(saved.status).toBe(303);
    expect(saved.headers.get("location")).toBe(`/host/events/${id}`);
    expect((await call("POST", `/host/events/${id}/reveal`, owner)).status).toBe(400);
  });

  it("404s HEAD, GET, a trailing slash and the wrong method", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      const head = await call("HEAD", `/host/events/${id}/reveal`, cookie);
      expect(head.status).toBe(404);
      expect(await head.text()).toBe("");
      expect((await call("GET", `/host/events/${id}/reveal`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/reveal/`, cookie)).status).toBe(404);
      expect((await call("PUT", `/host/events/${id}/reveal`, cookie)).status).toBe(404);
    }
  });

  it("404s a percent-encoded path, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      expect((await call("POST", `/host/events/${id}/${encode("reveal")}`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${encode(String(id))}/reveal`, cookie)).status).toBe(404);
    }
  });

  it("404s an id that isn't digits", async () => {
    const owner = await signIn(OWNER);
    expect((await call("POST", "/host/events/abc/reveal", owner)).status).toBe(404);
    expect((await call("POST", "/host/events/-1/reveal", owner)).status).toBe(404);
  });
});

function pickColour(id: number | string, cookie: string, body = "wrapper=forest") {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/wrapper`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body,
  });
}

describe("the band colour behind the host event gate", () => {
  it("sends a pick to sign in when there is no session", async () => {
    const id = await makeEvent();
    const res = await pickColour(id, "");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login`);
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    expect((await pickColour(id, other)).status).toBe(404);
    expect((await pickColour(MISSING_ID, owner)).status).toBe(404);
  });

  it("sends the owner back to the event page after a pick, and refuses a colour that isn't on the list", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    const saved = await pickColour(id, owner);
    expect(saved.status).toBe(303);
    expect(saved.headers.get("location")).toBe(`/host/events/${id}`);
    for (const body of ["wrapper=hotpink", "", "colour=forest"]) {
      const refused = await pickColour(id, owner, body);
      expect(refused.status, body).toBe(400);
      expect(await refused.text(), body).toBe("Choose one of the colours.");
    }
  });

  it("404s HEAD, a trailing slash and the wrong method", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      const head = await call("HEAD", `/host/events/${id}/wrapper`, cookie);
      expect(head.status).toBe(404);
      expect(await head.text()).toBe("");
      expect((await call("GET", `/host/events/${id}/wrapper`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/wrapper/`, cookie)).status).toBe(404);
      expect((await call("PUT", `/host/events/${id}/wrapper`, cookie)).status).toBe(404);
    }
  });

  it("404s a percent-encoded path and an id that isn't digits", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      expect((await call("POST", `/host/events/${id}/${encode("wrapper")}`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${encode(String(id))}/wrapper`, cookie)).status).toBe(404);
    }
    expect((await pickColour("abc", owner)).status).toBe(404);
    expect((await pickColour(-1, owner)).status).toBe(404);
  });
});

const INVITE_ACTIONS = ["/invite-only", "/invites", "/invites/remove"];

function postInviteForm(path: string, cookie: string, fields: Record<string, string>) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams(fields) });
}

describe("invites behind the host event gate", () => {
  it("sends a form to sign in when there is no session", async () => {
    const id = await makeEvent();
    for (const action of INVITE_ACTIONS) {
      const res = await call("POST", `/host/events/${id}${action}`);
      expect(res.status, action).toBe(302);
      expect(res.headers.get("location"), action).toBe(`${ORIGIN}/login`);
    }
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    for (const action of INVITE_ACTIONS) {
      expect((await call("POST", `/host/events/${id}${action}`, other)).status, action).toBe(404);
      expect((await call("POST", `/host/events/${MISSING_ID}${action}`, owner)).status, action).toBe(404);
    }
  });

  it("lets the owner switch invite-only, invite a guest and remove them", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const switched = await postInviteForm(`/host/events/${id}/invite-only`, owner, { invite_only: "1" });
    expect(switched.status).toBe(303);
    expect(switched.headers.get("location")).toBe(`/host/events/${id}`);
    const invited = await postInviteForm(`/host/events/${id}/invites`, owner, { email: "gate-guest@example.com" });
    expect(invited.status).toBe(303);
    expect(invited.headers.get("location")).toBe(`/host/events/${id}`);
    expect(sent).toHaveBeenCalledTimes(1);
    sent.mockRestore();
    const removed = await postInviteForm(`/host/events/${id}/invites/remove`, owner, { email: "gate-guest@example.com" });
    expect(removed.status).toBe(303);
    expect(removed.headers.get("location")).toBe(`/host/events/${id}`);
    expect((await postInviteForm(`/host/events/${id}/invites/remove`, owner, { email: "gate-guest@example.com" })).status).toBe(404);
  });

  it("404s HEAD, a trailing slash and the wrong method", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const action of INVITE_ACTIONS) {
        const res = await call("HEAD", `/host/events/${id}${action}`, cookie);
        expect(res.status, `HEAD ${action}`).toBe(404);
        expect(await res.text(), `HEAD ${action}`).toBe("");
        expect((await call("GET", `/host/events/${id}${action}`, cookie)).status, `GET ${action}`).toBe(404);
        expect((await call("PUT", `/host/events/${id}${action}`, cookie)).status, `PUT ${action}`).toBe(404);
        expect((await call("POST", `/host/events/${id}${action}/`, cookie)).status, `${action}/`).toBe(404);
      }
    }
  });

  it("404s a percent-encoded path, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      for (const action of INVITE_ACTIONS) {
        const encoded = `/${encode(action.slice(1))}`;
        expect((await call("POST", `/host/events/${id}${encoded}`, cookie)).status, encoded).toBe(404);
        expect((await call("POST", `/host/events/${encode(String(id))}${action}`, cookie)).status, action).toBe(404);
      }
      expect((await call("POST", `/host/events/${id}/invites/${encode("remove")}`, cookie)).status).toBe(404);
    }
  });

  it("404s an id that isn't digits", async () => {
    const owner = await signIn(OWNER);
    for (const action of INVITE_ACTIONS) {
      expect((await call("POST", `/host/events/abc${action}`, owner)).status, action).toBe(404);
      expect((await call("POST", `/host/events/-1${action}`, owner)).status, action).toBe(404);
    }
  });
});

const UPGRADE = "/upgrade";

describe("the upgrade routes behind the host event gate", () => {
  it("sends a signed-out visitor to sign in and back from the upgrade link for any id, and a form to sign in", async () => {
    const id = await makeEvent();
    for (const target of [id, MISSING_ID]) {
      const link = await call("GET", `/host/events/${target}${UPGRADE}`);
      expect(link.status, `${target}`).toBe(302);
      expect(link.headers.get("location"), `${target}`).toBe(`${ORIGIN}/login?next=${encodeURIComponent(`/host/events/${target}${UPGRADE}`)}`);
    }
    const form = await call("POST", `/host/events/${id}${UPGRADE}`);
    expect(form.status).toBe(302);
    expect(form.headers.get("location")).toBe(`${ORIGIN}/login`);
  });

  it("404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    for (const method of ["GET", "POST"]) {
      expect((await call(method, `/host/events/${id}${UPGRADE}`, other)).status, method).toBe(404);
      expect((await call(method, `/host/events/${MISSING_ID}${UPGRADE}`, owner)).status, method).toBe(404);
    }
  });

  it("gives the owner the page with the upgrade sheet open, and refuses a form with no tier", async () => {
    const id = await makeEvent();
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE id = ?").bind(id).run();
    const owner = await signIn(OWNER);
    const page = await call("GET", `/host/events/${id}${UPGRADE}`, owner);
    expect(page.status).toBe(200);
    expect(await page.text()).toMatch(/<dialog id="upgrade-sheet"[^>]* data-open-on-load=""/);
    expect((await call("POST", `/host/events/${id}${UPGRADE}`, owner)).status).toBe(400);
  });

  it("404s HEAD, a trailing slash, the wrong method, an id that isn't digits and a percent-encoded path, signed in or not", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      const head = await call("HEAD", `/host/events/${id}${UPGRADE}`, cookie);
      expect(head.status).toBe(404);
      expect(await head.text()).toBe("");
      expect((await call("PUT", `/host/events/${id}${UPGRADE}`, cookie)).status).toBe(404);
      for (const method of ["GET", "POST"]) {
        expect((await call(method, `/host/events/${id}${UPGRADE}/`, cookie)).status, `${method} trailing slash`).toBe(404);
        expect((await call(method, `/host/events/abc${UPGRADE}`, cookie)).status, `${method} abc`).toBe(404);
        expect((await call(method, `/host/events/${id}/${encode("upgrade")}`, cookie)).status, `${method} encoded segment`).toBe(404);
        expect((await call(method, `/host/events/${encode(String(id))}${UPGRADE}`, cookie)).status, `${method} encoded id`).toBe(404);
      }
    }
  });

  it("answers the Stripe webhook only to a POST at its exact path", async () => {
    for (const [method, path] of [["GET", "/stripe/webhook"], ["HEAD", "/stripe/webhook"], ["PUT", "/stripe/webhook"], ["POST", "/stripe/webhook/"]]) {
      expect((await call(method!, path!)).status, `${method} ${path}`).toBe(404);
    }
    expect((await call("POST", "/stripe/webhook")).status).toBe(400);
  });
});

describe("extending behind the host event gate", () => {
  it("sends a host with no session to sign in, and 404s another host's event and a missing one", async () => {
    const id = await makeEvent();
    const res = await call("POST", `/host/events/${id}/extend`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login`);
    const other = await signIn("gate-other@example.com");
    const owner = await signIn(OWNER);
    expect((await call("POST", `/host/events/${id}/extend`, other)).status).toBe(404);
    expect((await call("POST", `/host/events/${MISSING_ID}/extend`, owner)).status).toBe(404);
  });

  it("extends the owner's event once, then refuses", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    const extended = await call("POST", `/host/events/${id}/extend`, owner);
    expect(extended.status).toBe(303);
    expect(extended.headers.get("location")).toBe(`/host/events/${id}`);
    expect((await call("POST", `/host/events/${id}/extend`, owner)).status).toBe(409);
  });

  it("404s HEAD, a trailing slash and the wrong method, signed in or not, without extending", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      const head = await call("HEAD", `/host/events/${id}/extend`, cookie);
      expect(head.status).toBe(404);
      expect(await head.text()).toBe("");
      expect((await call("GET", `/host/events/${id}/extend`, cookie)).status).toBe(404);
      expect((await call("PUT", `/host/events/${id}/extend`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${id}/extend/`, cookie)).status).toBe(404);
    }
    const row = await env.DB.prepare("SELECT extended FROM events WHERE id = ?").bind(id).first<{ extended: number }>();
    expect(row!.extended).toBe(0);
  });

  it("404s a percent-encoded path, signed in or not, without extending", async () => {
    const id = await makeEvent();
    const owner = await signIn(OWNER);
    for (const cookie of ["", owner]) {
      expect((await call("POST", `/host/events/${id}/${encode("extend")}`, cookie)).status).toBe(404);
      expect((await call("POST", `/host/events/${encode(String(id))}/extend`, cookie)).status).toBe(404);
    }
    const row = await env.DB.prepare("SELECT extended FROM events WHERE id = ?").bind(id).first<{ extended: number }>();
    expect(row!.extended).toBe(0);
  });

  it("404s an id that isn't digits", async () => {
    const owner = await signIn(OWNER);
    expect((await call("POST", "/host/events/abc/extend", owner)).status).toBe(404);
    expect((await call("POST", "/host/events/-1/extend", owner)).status).toBe(404);
  });
});
