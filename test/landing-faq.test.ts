import { describe, expect, it } from "vitest";
import { landingPage } from "../src/pages/landing";

describe("landing FAQ and headline", () => {
  it("answers whether it can be set up early and whether a photographer is still needed", () => {
    const page = landingPage(false);
    const faq = page.slice(page.indexOf('class="faq"'), page.indexOf('class="closing"'));
    expect(faq).toContain("<summary>Can I set it up before the day?</summary>");
    expect(faq).toContain("<summary>Do I still need a photographer?</summary>");
  });

  it("breaks the headline by hand into two lines", () => {
    const page = landingPage(false);
    const headline = /<h1>([^<]*)<\/h1>/.exec(page)![1]!;
    expect(headline.split("\n")).toEqual(["Everyone’s photos,", "all in one place."]);
  });
});
