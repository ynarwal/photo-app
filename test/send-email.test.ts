import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail } from "../src/core/email";

const MESSAGE = { to: "secret-guest@example.com", subject: "Hello", text: "Hi" };

const logged = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((call) => call.map(String).join(" ")).join("\n");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sendEmail", () => {
  it("returns true and posts to Resend with a timeout signal", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    expect(await sendEmail(env, "invite", MESSAGE)).toBe(true);
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect((init as RequestInit).signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ from: "hello@example.test", ...MESSAGE });
  });

  it("returns false within the timeout when Resend never answers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          const signal = (init as RequestInit).signal!;
          signal.addEventListener("abort", () => reject(signal.reason));
        }),
    );
    const started = Date.now();
    expect(await sendEmail(env, "digest", MESSAGE, 50)).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("logs the kind and status on a failed send, never the address", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("no", { status: 503 }));
    expect(await sendEmail(env, "sign-in", MESSAGE)).toBe(false);
    const log = logged(errors);
    expect(log).toContain("email sign-in failed: status 503");
    expect(log).not.toContain("secret-guest");
  });

  it("logs the kind on a timeout, never the address", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          const signal = (init as RequestInit).signal!;
          signal.addEventListener("abort", () => reject(signal.reason));
        }),
    );
    await sendEmail(env, "recap", MESSAGE, 20);
    const log = logged(errors);
    expect(log).toContain("email recap failed: timed out");
    expect(log).not.toContain("secret-guest");
  });

  it("logs and rethrows any other error so the caller decides", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));
    await expect(sendEmail(env, "expiry-warning", MESSAGE)).rejects.toThrow("network down");
    expect(logged(errors)).toContain("email expiry-warning failed: network down");
  });
});

describe("email transport", () => {
  it("is only in src/core/email.ts", async () => {
    const sources = import.meta.glob("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const posting = Object.entries(sources)
      .filter(([, source]) => source.includes("api.resend.com"))
      .map(([path]) => path);
    expect(posting).toEqual(["../src/core/email.ts"]);
  });
});
