# Redesign plan

The app is moving from the Studio look to one modelled on the design language of https://impeccable.style: thin condensed headings on near-white paper, black square-cornered buttons, one gold accent, and small teal dots for things that are live. We borrow the type, colour, spacing and control shapes. We don't copy its logo, wording, artwork or code.

`PRODUCT.md` is unchanged and still wins. So do the host's paid band colours, the access rules and every existing test of behaviour.

## The look

| Role | Light | Dark |
| --- | --- | --- |
| Page | `#f8f8f8` | `#0f0f0f` |
| Raised surface | `#fdfdfd` | `#1f1f1f` |
| Sunken track | `#eeeeee` | `#282828` |
| Text | `#1b1b1b` | `#e8e8e8` |
| Secondary text | `#585858` | `#b4b4b4` |
| Gold, with `#0b0903` on it | `#ffba00` | `#ffba00` |
| Live dot | `#0fb6ac` | `#0fb6ac` |
| Live text | `#035d57` | `#8ed3cc` |
| Danger | `#b23b1d` | `#f37e61` |

- **Type:** Alumni Sans at weights 200 to 300 for large headings only, 28px and up, because thin strokes are hard to read when small. Albert Sans for everything else, JetBrains Mono for counts, times and links. All three are under the SIL Open Font License and served by the Worker. Together they are smaller than the fonts they replace.
- **Corners:** 3px on buttons and tags, 8px on inputs, cards, panels and covers, 20px on sheets and dialogs. The Add photos button, avatars, toasts, chips, switches, tracks and dots are round. Photos stay square.
- **Gold** fills the Add photos button, the one thing a guest is there to do. Gold and the bright teal are never text on a light page, because they are too pale to read.
- **Controls** look physical: a sunken grey track holds a raised white thumb. Buttons are ink, and only one per screen is filled.
- **Dark mode**, the photo viewer and the slideshow share the dark palette.

## Steps

`DESIGN.md` describes the look in full. After it merges, each step is a factory issue, built one at a time in this order. A step that is too big for one pull request becomes several issues.

1. Keep the screenshots CI takes when an end-to-end test fails, so baselines can be refreshed from them.
2. Rewrite `DESIGN.md` for the new look.
3. Fonts, colour tokens and shared controls: buttons, inputs, switches, sheets and toasts.
4. Guest event page: header, tabs, grid, uploads and the bottom bar.
5. Photo viewer and comments.
6. Join, password, invite and sign-in screens.
7. Host pages: event list, new event, event page and its sheets.
8. Slideshow, reveal screen and print kit.
9. Landing page. It is being rebuilt around things people can try, so it has its own plan in `docs/landing-plan.md`.
10. Not-found, privacy and terms pages, and emails.
11. Review every page with the impeccable skill, and fix what it finds. The old font files stay served, because the route list in `test/access.test.ts` includes them, but no page uses them.

## How each step is checked

Unit tests and the end-to-end suite must pass, with no test removed or loosened. A test that pins an old colour or size gets the new value. Each page is looked at in a browser at phone and desktop width, in light and dark, and text contrast stays at 4.5:1 or better.
