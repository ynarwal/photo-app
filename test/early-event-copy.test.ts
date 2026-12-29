import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { TRY_OUT_PHOTOS } from "../src/core/event-start";

const SOONER_WORDS = "change the date to today to start sooner";

async function page(path: string): Promise<string> {
  const response = await exports.default.fetch(new Request(`https://example.com${path}`));
  return response.text();
}

describe("the early-event answers", () => {
  it("say on the landing page that an early event takes only the try-out photos until the day before", async () => {
    const html = await page("/");
    const answer = /<summary>Can I set it up early\?<\/summary>([\s\S]*?)<\/details>/.exec(html)?.[1] ?? "";
    expect(answer).toContain(`up to ${TRY_OUT_PHOTOS} photos in all until the day before its date`);
    expect(answer).toContain(SOONER_WORDS);
    expect(answer).toContain("a last call for the MC");
  });

  it("say on the pricing page that an early event takes only the try-out photos until the day before", async () => {
    const html = await page("/pricing");
    const answer = /<b>Planning ahead\?<\/b>([^<]*)<\/p>/.exec(html)?.[1] ?? "";
    expect(answer).toContain(`Until the day before its date, it takes only ${TRY_OUT_PHOTOS} photos in all`);
    expect(answer).toContain(SOONER_WORDS);
    expect(answer).toContain("on either plan");
  });
});
