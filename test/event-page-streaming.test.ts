import { env, exports } from "cloudflare:workers";
import { expect, it, vi } from "vitest";

it("sends the head through the full Worker before the photo query finishes", async () => {
  const token = "b".repeat(32);
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Streamy", "2026-06-01", token, Date.now())
    .run();

  let releaseBatch = () => {};
  const batchGate = new Promise<void>((resolve) => {
    releaseBatch = resolve;
  });
  const realBatch = env.DB.batch.bind(env.DB);
  vi.spyOn(env.DB, "batch").mockImplementation(async (statements) => {
    await batchGate;
    return realBatch(statements);
  });

  try {
    const response = await exports.default.fetch(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });

    expect(response.status).toBe(200);
    const policy = response.headers.get("content-security-policy") ?? "";
    expect(policy).toContain("script-src 'self'");
    expect(response.headers.get("x-frame-options")).toBe("DENY");

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let firstChunk = "";
    while (!firstChunk.includes("<body")) {
      const chunk = await reader.read();
      if (chunk.done) break;
      firstChunk += decoder.decode(chunk.value, { stream: true });
    }
    expect(firstChunk).toContain("</head>");
    expect(firstChunk).toContain("<body");
    expect(firstChunk).not.toContain('id="grid"');
    const preloaded = [...firstChunk.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((match) => match[1]);

    releaseBatch();
    let rest = "";
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      rest += new TextDecoder().decode(chunk.value);
    }
    expect(rest).toContain('id="grid"');
    expect(rest).toContain("</html>");
    const bodyScripts = [...rest.matchAll(/<script type="module" src="([^"]+)">/g)].map((match) => match[1]);
    expect(preloaded).toEqual(["guest", "viewer", "upload"].map((name) => expect.stringMatching(new RegExp(`^/assets/${name}\\.[0-9a-f]+\\.js$`))));
    expect(bodyScripts).toEqual(expect.arrayContaining(preloaded));
  } finally {
    releaseBatch();
    vi.restoreAllMocks();
  }
});
