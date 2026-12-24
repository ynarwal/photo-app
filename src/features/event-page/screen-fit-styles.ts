import { SHORT_SCREEN } from "./short-screen";

export const SCREEN_FIT_CSS = `body.event #admin-bar ~ #top { top: env(safe-area-inset-top); padding-top: 6px; }
#top .photo-count { order: 3; display: flex; align-items: center; gap: 6px; }
body.event #admin-bar ~ #top.compact::after { top: calc(-1 * env(safe-area-inset-top)); }
@media ${SHORT_SCREEN} {
  body.event #top, body.event #admin-bar ~ #top { position: relative; top: 0; }
  body.event #top .actions > * { position: relative; }
  body.event #top .actions > *::after { content: ""; position: absolute; inset: -5px 0; }
  body.event:has(#add) :is(#toolbar, .welcome, .gb-head) { padding-right: calc(168px + env(safe-area-inset-right)); }
}
#new-photos-spot { position: sticky; top: calc(62px + env(safe-area-inset-top)); z-index: 2; display: flex; align-items: flex-start; justify-content: center; height: 0; }
@media ${SHORT_SCREEN} { #new-photos-spot { top: env(safe-area-inset-top); } }
body.event.selecting #new-photos:not([hidden]) { display: none; }
@media ${SHORT_SCREEN} { body.event div#empty, body.event p#empty, body.event p#empty-mine { position: static; transform: none; margin: var(--space-lg) 0 0; } }
`;
