import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes } from "./fake-images";

const ORIGIN = "https://example.com";
const FILES = ["display", "original", "thumb"];

let token = "";
let eventId = 0;

beforeEach(async () => {
  token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('lost@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id")
    .bind(token, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});

type Batch = D1Database["batch"];

// The database with its photo insert replaced, so a test can lose the answer or the whole write.
function withInsert(insert: (save: () => ReturnType<Batch>) => ReturnType<Batch>, isDownAfter = false): Env {
  let isInserting = false;
  let isDown = false;
  const db = new Proxy(env.DB, {
    get(target, property) {
      if (property === "prepare") {
        return (sql: string) => {
          if (isDown) throw new Error("the database is down");
          isInserting = sql.includes("INSERT OR IGNORE INTO photos ") || (isInserting && sql.includes("INTO photo_uploaders"));
          return target.prepare(sql);
        };
      }
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) => {
          if (!isInserting) return target.batch(statements);
          isInserting = false;
          isDown = isDownAfter;
          return insert(() => target.batch(statements));
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return Object.create(env, { DB: { value: db } });
}

async function upload(withEnv: Env): Promise<number> {
  const form = new FormData();
  form.append("original", new File([imageBytes("image/png", [1, 2, 3])], "a.png", { type: "image/png" }));
  form.append("thumb", new File([imageBytes("image/jpeg", [4])], "thumb.jpg", { type: "image/jpeg" }));
  form.append("display", new File([imageBytes("image/jpeg", [5])], "display.jpg", { type: "image/jpeg" }));
  const guestCookie = await signedGuestCookie(token, crypto.randomUUID());
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${token}/photos`, { method: "POST", headers: { cookie: `guest_name=Ann; ${guestCookie}` }, body: form }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response.status;
}

const rows = () => env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(eventId).first("n");

async function files(): Promise<string[]> {
  const stored = await env.PHOTOS.list({ prefix: `events/${eventId}/` });
  return stored.objects.map(({ key }) => key.split("/").pop() ?? "").sort();
}

describe("a photo whose save lost its answer", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("keeps its files and counts as added when the row went in", async () => {
    const answerLost = withInsert(async (save) => {
      await save();
      throw new Error("Network connection lost.");
    });
    expect(await upload(answerLost)).toBe(201);
    expect(await rows()).toBe(1);
    expect(await files()).toEqual(FILES);
  });

  it("leaves no files behind when the row never went in", async () => {
    const neverSaved = withInsert(() => Promise.reject(new Error("Network connection lost.")));
    expect(await upload(neverSaved)).toBe(500);
    expect(await rows()).toBe(0);
    expect(await files()).toEqual([]);
  });

  it("keeps its files when nobody can say whether the row went in", async () => {
    const answerLost = withInsert(async (save) => {
      await save();
      throw new Error("Network connection lost.");
    }, true);
    expect(await upload(answerLost)).toBe(500);
    expect(await rows()).toBe(1);
    expect(await files()).toEqual(FILES);
  });
});
