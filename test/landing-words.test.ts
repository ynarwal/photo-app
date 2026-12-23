import { describe, expect, it } from "vitest";
import { SAMPLE_KINDS } from "../src/features/demo";
import { questions } from "../src/pages/landing-copy";
import { landingPage, type LandingShown } from "../src/pages/landing";

const QUESTIONS = questions("usd");
const NOT_SHOWN_AT_FIRST = "head, script, template, noscript, dialog, .sticky-bar, .picker, .tap-hint, [data-way=password], [data-way=invite], .check-done, details > p";
const PICTURES_OF_THE_APP = ".frame, .sign, .steps-phone, .door-view, .desk, .pile, .viewer, .slide-frame, .tent, .doorway, .present, .pack-fan";
const WORD = /[\p{L}\p{N}]/u;
const MOST_WORDS = 600;

async function wordsOn(page: string, leftOut: string): Promise<string[]> {
  const remove = { element: (element: Element) => { element.remove(); } };
  const shown = leftOut.split(", ").reduce((rewriter, selector) => rewriter.on(selector, remove), new HTMLRewriter());
  const text = (await shown.transform(new Response(page)).text()).replace(/<!--.*?-->|<[^>]*>/gs, " ");
  return text.split(/\s+/).filter((word) => WORD.test(word));
}

const PAGES: LandingShown[] = ["home", ...SAMPLE_KINDS];

describe("how much there is to read on the landing page", () => {
  it("stays under 600 words for every kind of event, questions closed, not counting words inside pictures of the app", async () => {
    for (const kind of PAGES) {
      const words = await wordsOn(landingPage(false, undefined, kind), `${NOT_SHOWN_AT_FIRST}, ${PICTURES_OF_THE_APP}`);
      expect(words.join(" "), kind).toContain("Is it really free?");
      expect(words.length, kind).toBeGreaterThan(300);
      expect(words.length, kind).toBeLessThan(MOST_WORDS);
    }
  });

  it("answers each question in one or two sentences", () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(13);
    for (const [question = "", answer = ""] of QUESTIONS) {
      const sentences = answer.replace(/(\d)\.(\d)/g, "$1$2").match(/[.!?](?=\s|$)/g) ?? [];
      expect(sentences.length, question).toBeGreaterThanOrEqual(1);
      expect(sentences.length, question).toBeLessThanOrEqual(2);
    }
  });
});
