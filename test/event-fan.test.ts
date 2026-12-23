import { expect, it } from "vitest";
import { cardsShown, useOf } from "../src/features/demo/client/_event-fan";
import { START_PACK } from "../src/features/plans";
import { eventFan } from "../src/pages/event-fan";
import { landingPage } from "../src/pages/landing";

const cardsIn = (markup: string) => [...markup.matchAll(/<button type="button" class="event-card"([^>]*)>.*?<\/button>/g)].map(([card, attributes = ""]) => ({ card, isUsed: attributes.includes('aria-pressed="true"'), isDisabled: attributes.includes(" disabled"), isHidden: attributes.includes(" hidden") }));

it("deals the pack the picker starts on, with one event used, before any script runs", () => {
  const cards = cardsIn(eventFan());
  expect(cards.filter(({ isHidden }) => !isHidden)).toHaveLength(START_PACK.events);
  expect(cards.map(({ isUsed }) => isUsed)).toEqual([true, ...cards.slice(1).map(() => false)]);
  expect(cards.every(({ isDisabled }) => isDisabled)).toBe(true);
  for (const { card, isUsed } of cards) expect(card).toContain(`<small>${useOf(isUsed)}</small>`);
  expect(eventFan()).toContain('<p class="left-count" role="status"><b>4</b> of 5 left to use</p>');
});

it("shows a card for each event bought, up to ten, and fewer where they would be too narrow to tap", () => {
  expect([3, 4, 5, 7, 10].map((bought) => cardsShown(bought, 720))).toEqual([3, 4, 5, 7, 10]);
  expect([15, 50].map((bought) => cardsShown(bought, 720))).toEqual([10, 10]);
  for (const width of [280, 320, 335, 500]) {
    const shown = cardsShown(50, width);
    expect((width * 0.72) / (shown - 1), `${shown} cards in ${width}px`).toBeGreaterThanOrEqual(44);
  }
  expect(cardsShown(50, 280)).toBe(5);
  expect(cardsShown(50, 0)).toBe(3);
});

it("sits on the landing page between the gift and the questions, and leads to the organisers page", () => {
  const page = landingPage(false);
  const places = ['class="pricing"', 'class="gifting offer-show"', 'class="several offer-show flip"', 'class="faq"'].map((section) => page.indexOf(section));
  expect(places.every((place) => place > 0)).toBe(true);
  expect(places).toEqual([...places].sort((a, b) => a - b));
  const several = page.slice(places[2], places[3]);
  expect(several).toContain("Buy any size, from 3 events, and save 10% to 30%.");
  expect(several).toContain('<a class="offer-act" href="/organisers">For organisers</a>');
  expect(page.slice(places[1], places[2])).toContain('<a class="offer-act" href="/gift">Gift an event</a>');
});
