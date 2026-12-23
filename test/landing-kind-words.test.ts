import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { escapeHtml } from "../src/core/html";
import { KIND_PATHS, SAMPLE_KINDS, type LandingSamples, type SampleKind } from "../src/features/demo";
import { FREE_LIMIT, GUEST_LIMITS, PACK_RANGE } from "../src/features/plans";
import { KIND_PAGES, questions } from "../src/pages/landing-copy";

const OTHER_KINDS = SAMPLE_KINDS.filter((kind) => kind !== "wedding");

async function open(path: string): Promise<string> {
  return (await exports.default.fetch(`https://example.com${path}`)).text();
}

function withoutSamples(page: string): string {
  return page.replace(/<template id="landing-samples">.*?<\/template>/s, "");
}

function samplesOn(page: string): LandingSamples {
  const escaped = /<template id="landing-samples">(.*?)<\/template>/s.exec(page)![1]!;
  return JSON.parse(escaped.replaceAll("&quot;", '"').replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))));
}

function faqOn(page: string): string {
  return page.slice(page.indexOf('class="faq"'), page.indexOf('class="closing"'));
}

function questionsOf(kind: SampleKind): string[] {
  return KIND_PAGES[kind].questions.map(([question]) => question);
}

describe("words on each kind's page that follow the kind", () => {
  it("serves a trip's, a race's and a work event's own section ledes and questions, before any script runs", async () => {
    for (const kind of ["trip", "race", "work"] as const) {
      const page = withoutSamples(await open(KIND_PATHS[kind]));
      const { ledes, questions: own } = KIND_PAGES[kind];
      expect(page, kind).toContain(`<span data-say="lede-screen-show">${escapeHtml(ledes["screen-show"])}</span>`);
      expect(page, kind).toContain(`<span data-say="lede-print">${escapeHtml(ledes.print)}</span>`);
      expect(page, kind).toContain(`<p class="lede"><span class="paid-tag">Paid</span>Pick when guests see each other’s photos. <span data-say="lede-reveal">${escapeHtml(ledes.reveal)}</span></p>`);
      for (const [i, [question, answer]] of own.entries()) {
        expect(faqOn(page), kind).toContain(`<details><summary><span data-say="question-${i}">${escapeHtml(question)}</span></summary><p data-say="answer-${i}">${escapeHtml(answer)}</p></details>`);
      }
      expect(page, kind).not.toContain("Photos appear on any TV or projector as guests add them.");
      for (const wedding of questionsOf("wedding")) expect(page, kind).not.toContain(escapeHtml(wedding));
    }
  });

  it("keeps the wedding's words on the home page, its questions right after whether it is free", async () => {
    const faq = faqOn(withoutSamples(await open("/")));
    const asked = [...faq.matchAll(/<summary>(?:<span data-say="question-\d">)?([^<]*)/g)].map((match) => match[1]);
    expect(asked.slice(0, 3)).toEqual(["Is it really free?", "Can grandparents use it?", "Does it work for trips or birthdays?"]);
    expect(withoutSamples(await open("/"))).toContain('<span data-say="lede-screen-show">Photos appear on any TV or projector as guests add them.</span>');
  });

  it("gives the browser every kind's ledes and questions, so a tab tap changes them in place", async () => {
    const samples = samplesOn(await open("/"));
    for (const kind of SAMPLE_KINDS) {
      const { words } = samples[kind];
      const { ledes, questions: own } = KIND_PAGES[kind];
      for (const [section, lede] of Object.entries(ledes)) expect(words[`lede-${section}`], `${kind} ${section}`).toBe(lede);
      for (const [i, [question, answer]] of own.entries()) {
        expect(words[`question-${i}`], kind).toBe(question);
        expect(words[`answer-${i}`], kind).toBe(answer);
      }
    }
  });

  it("writes each kind its own screen, print and access ledes and questions, none repeating a shared question", () => {
    const shared = questions("usd").map(([question]) => question);
    for (const kind of OTHER_KINDS) {
      for (const section of ["screen-show", "print", "access", "reveal"] as const) {
        expect(KIND_PAGES[kind].ledes[section], `${kind} ${section}`).not.toBe(KIND_PAGES.wedding.ledes[section]);
      }
      for (const question of questionsOf(kind)) {
        expect(shared, kind).not.toContain(question);
        expect(questionsOf("wedding"), kind).not.toContain(question);
      }
    }
  });

  it("takes the free limit, the largest event and the pack from the plans, so the answers can't drift", () => {
    const answerTo = (kind: SampleKind, question: string) => KIND_PAGES[kind].questions.find(([asked]) => asked === question)?.[1];
    const largest = Math.max(...Object.values(GUEST_LIMITS).filter((limit) => limit !== null));
    expect(answerTo("trip", "Does each of us have to pay?")).toContain(`only for more than ${FREE_LIMIT} people adding photos`);
    expect(answerTo("conference", "Will it cope with a few hundred people?")).toContain(`takes up to ${largest} people who add photos`);
    expect(answerTo("work", "Can I buy for several events?")).toContain(`a pack of ${PACK_RANGE.fewest} to ${PACK_RANGE.most} events, at any size, and each one costs ${PACK_RANGE.leastOff}% to ${PACK_RANGE.mostOff}% less`);
  });

  it("answers each kind's questions in one or two sentences", () => {
    for (const kind of SAMPLE_KINDS) {
      for (const [question, answer] of KIND_PAGES[kind].questions) {
        const sentences = answer.match(/[.!?](?=\s|$)/g) ?? [];
        expect(sentences.length, question).toBeGreaterThanOrEqual(1);
        expect(sentences.length, question).toBeLessThanOrEqual(2);
      }
    }
  });
});
