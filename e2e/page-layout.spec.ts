import { layoutProblems } from "./page-layout";
import { CHANGES } from "./page-layout-changes";
import { GUEST_SCREENS, HOST_SCREENS, KNOWN_PROBLEMS, PUBLIC_SCREENS } from "./page-layout-rules";
import { expect, type Page, test } from "./test";

test.use({ viewport: { width: 320, height: 568 } });

async function problemsIn(page: Page, body: string): Promise<string[]> {
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width"><style>* { box-sizing: border-box; } body { margin: 16px; font: 16px/1.5 sans-serif; } h2, p { margin: 0; } .bar { display: flex; overflow-x: auto; } .bar button { flex: none; width: 150px; }</style>${body}`);
  return page.evaluate(layoutProblems);
}

const EMAIL_CARD = '<form style="background: white; padding: 16px"><label for="email">Email me when new photos are added</label><input id="email" style="width: 100%"></form>';
const LONG_WORD = "Donaudampfschifffahrtsgesellschaftskapitänsgeburtstagsfeier";
const tabs = (chosen: string) => `<div class="bar">${["One", "Two", "Three"].map((name) => `<button aria-pressed="${name === chosen}">${name}</button>`).join("")}</div>`;

// Each fault beside a page that looks much the same and is fine, so the check can neither miss one nor cry wolf.
const FAULTS = [
  {
    fault: "text drawn over a card",
    bad: `${EMAIL_CARD}<h2 style="position: fixed; top: 30px; left: 40px; pointer-events: none">No photos yet</h2>`,
    good: `${EMAIL_CARD}<h2>No photos yet</h2>`,
    says: /^text over text: label "Email me.*" and h2 "No photos yet"/,
  },
  {
    fault: "two lines pulled together, further down than the screen",
    bad: '<div style="height: 2000px"></div><p>First line</p><p style="margin-top: -20px">Second line</p>',
    good: '<div style="height: 2000px"></div><p>First line</p><p>Second line</p>',
    says: /^text over text: p "First line" and p "Second line"/,
  },
  {
    fault: "a see-through card on another card, where a solid one would hide it",
    bad: '<p>Under</p><div style="position: absolute; top: 16px; background: rgb(255 255 255 / 0.3)">Over</div>',
    good: '<p>Under</p><div style="position: absolute; top: 16px; background: white">Over</div>',
    says: /^text over text: p "Under" and div "Over"/,
  },
  {
    fault: "text cut off with no dots",
    bad: '<p style="width: 100px; overflow: hidden; white-space: nowrap">A name far too long for its box</p>',
    good: '<p style="width: 100px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis">A name far too long for its box</p>',
    says: /^text cut off: p "A name far too long/,
  },
  {
    fault: "a word cut off in a box that shortens to two lines",
    bad: `<h2 style="display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden">${LONG_WORD}</h2>`,
    good: '<h2 style="display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden">A name with so many words in it that it fills three whole lines of the screen</h2>',
    says: /^text cut off: h2 "Donaudampf/,
  },
  {
    fault: "a line cut in half by the bottom of its box",
    bad: '<p style="height: 36px; overflow: hidden">Two lines of words in a box with room for only one and a half</p>',
    good: '<p style="height: 48px; overflow: hidden">Two lines of words in a box with room for them</p>',
    says: /^text cut off: p "Two lines of words/,
  },
  {
    fault: "a word wider than the screen",
    bad: `<h2 style="overflow: visible">${LONG_WORD}</h2>`,
    good: `<h2 style="overflow-wrap: anywhere">${LONG_WORD}</h2>`,
    says: /^text off screen: h2 "Donaudampf/,
  },
  {
    fault: "a page that scrolls sideways",
    bad: '<div style="width: 400px; height: 20px"></div>',
    good: '<div style="overflow-x: auto"><div style="width: 400px; height: 20px"></div></div>',
    says: /^page scrolls sideways: it is 416px wide on a 320px screen/,
  },
  {
    fault: "a chosen tab outside its bar",
    bad: tabs("Three"),
    good: tabs("One"),
    says: /^tab out of view: button "Three" is at 316 to 466 in a bar from 16 to 304/,
  },
  {
    fault: "a chosen tab that starts before its bar",
    bad: `${tabs("One").replace("One<", `${LONG_WORD}<`).replace("<button", '<button style="margin-left: -40px; width: 400px"')}`,
    good: `${tabs("One").replace("One<", `${LONG_WORD}<`).replace("<button", '<button style="width: 400px"')}`,
    says: /^tab out of view: button "Donau.*" is at -24 to 376/,
  },
  {
    fault: "a button past the edge of the screen",
    bad: '<div style="overflow: hidden"><button style="margin-left: 310px; width: 100px">Save</button></div>',
    good: '<div style="overflow-x: auto"><button style="margin-left: 310px; width: 100px">Save</button></div>',
    says: /^control off screen: button "Save"/,
  },
  {
    fault: "a button that can't be scrolled to",
    bad: '<button style="position: fixed; top: 700px">Save</button>',
    good: '<button style="position: absolute; top: 700px">Save</button>',
    says: /^control off screen: button "Save" can't be scrolled into view/,
  },
  {
    fault: "a button under something else",
    bad: '<button>Save</button><div id="veil" style="position: fixed; inset: 0"></div>',
    good: '<button>Save</button><div id="veil" style="position: fixed; inset: 0; pointer-events: none"></div>',
    says: /^control covered: button "Save" by #veil/,
  },
];

for (const { fault, bad, good, says } of FAULTS) {
  test(`the layout check notices ${fault}`, async ({ page }) => {
    expect(await problemsIn(page, bad)).toContainEqual(expect.stringMatching(says));
    expect(await problemsIn(page, good)).toEqual([]);
  });
}

test("the layout check leaves the page scrolled where it was", async ({ page }) => {
  await problemsIn(page, `${tabs("One")}<div style="height: 2000px"></div><button>Save</button>`);
  const places = await page.evaluate(() => [scrollY, document.querySelector(".bar")!.scrollLeft]);
  expect(places).toEqual([0, 0]);
});

test("a known problem names only pages and states that are checked, each by its own name", () => {
  const names = [...GUEST_SCREENS, ...HOST_SCREENS, ...PUBLIC_SCREENS, ...CHANGES].map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
  for (const { screens, reason } of KNOWN_PROBLEMS) {
    expect(reason).not.toBe("");
    expect(names).toEqual(expect.arrayContaining(screens));
  }
});
