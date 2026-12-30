import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../src/core/kept-days";
import { END_DATE_MAX_DAYS_AFTER } from "../src/features/host-home";
import { landingPage } from "../src/pages/landing";
import { MULTI_DAY_QUESTION } from "../src/pages/landing-copy";

describe("landing FAQ and headline", () => {
  it("answers whether it can be set up early and whether a photographer is still needed", () => {
    const page = landingPage(false);
    const faq = page.slice(page.indexOf('class="faq"'), page.indexOf('class="closing"'));
    expect(faq).toContain("<summary>Can I set it up early?</summary>");
    expect(faq).toContain("<summary>Do I need a photographer?</summary>");
  });

  it("says an event can run for several days, up to the end-date limit, and is kept from its last day", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    const faq = page.slice(page.indexOf('class="faq"'), page.indexOf('class="closing"'));
    const asked = `<summary>${MULTI_DAY_QUESTION}</summary><p>`;
    expect(faq).toContain(asked);
    const answer = faq.slice(faq.indexOf(asked) + asked.length).split("</p>")[0];
    expect(answer).toContain(`end date up to ${END_DATE_MAX_DAYS_AFTER} days after its first day`);
    expect(answer).toContain(`${FREE_KEPT_DAYS} or ${PAID_KEPT_DAYS} days from the last day`);
  });

  it("breaks the headline by hand into two lines", () => {
    const page = landingPage(false);
    const headline = /<h1>([^<]*)<\/h1>/.exec(page)![1]!;
    expect(headline.split("\n")).toEqual(["Everyone’s photos,", "all in one place."]);
  });
});
