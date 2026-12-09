---
name: ui-review
description: Use for any change that touches HTML, CSS or page layout in this app, when building it or reviewing it. Covers how to look at the result on real phone browsers, the app's taste rules, iOS Safari traps, and the rubric for passing or failing UI work.
---

# UI review

Passing tests is not the same as looking right. Every UI change gets looked at on a phone-sized screen.

## Look before you ship

1. Run the e2e suite. It saves a full-page screenshot of each key page on the `phone` project, in light and dark mode.
2. Open every screenshot of a page your change touches with the Read tool, in light and dark mode.
3. For each one, write down what is wrong with it, using the rules below. If nothing is wrong, say what you checked.
4. Fix what you found, then look again.

## Taste rules

- **Edges:** every element on a card shares the same left and right edges. Nothing sticks out of its card or past the screen edge.
- **Form fields:** all inputs look like siblings. They have the same height, font size, padding, border and radius, and their text is left-aligned. A date or select input must look like a text input.
- **Spacing:** use one scale (4, 8, 16, 24px). No one-off margins to nudge something into place.
- **One primary action** per screen, in the accent colour. Secondary actions are outlined or plain.
- **Touch:** tap targets are at least 44px tall. Controls that sit close together still have room between them.
- **Contrast:** at least 4.5:1 for text in both themes. Check dark mode on purpose; it isn't an afterthought.
- **States:** empty, loading and error states are designed. They have a short plain sentence and a next step, not a blank area or a raw error.
- **Copy and dates:** match the tone and formats already in the app and in `PRODUCT.md` (for example "Wed 9 Dec").
- **Calm:** fewer lines, borders and boxes are better. Don't stack a border under a top bar that already has one.

## iOS Safari traps

The tests run in Chromium, but every browser on an iPhone (Chrome included) uses WebKit, so check your CSS against these by reading it.


- Native `date`, `time` and `select` inputs centre their text and have a minimum width that can push them past `width: 100%`. Reset them with `appearance: none; min-width: 0; text-align: left`, and left-align `::-webkit-date-and-time-value`.
- Inputs with text under 16px make Safari zoom the page in on focus. Keep inputs at 16px or more.
- `100vh` includes the area behind the address bar. Use `100dvh`.
- Fixed bars and bottom buttons need `env(safe-area-inset-*)` padding for the notch and home indicator.
- `:hover` styles stick after a tap. Don't hide anything important behind hover.

## Reviewer rubric

Fail the pull request if any screenshot of a touched page shows any of these, in either theme:

- something overflowing its card or the screen;
- misaligned edges;
- an input that looks different from its siblings;
- a tap target under 44px;
- text failing contrast;
- an undesigned empty or error state.

In the summary, list each problem with its page and theme, so the fixer knows exactly what to change.
