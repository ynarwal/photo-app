import type { Child } from "hono/jsx";
import type { SafeHtml } from "./safe-html";

export type SettingSwitch = { path: string; field: string; title: string; hint: string; isOn: boolean };

// A part of the event page to tap. `covers` finds the part, and `outlines` the pieces of it to draw the outline around when that isn't all of it.
export type OnPart = { in: "part"; covers: string; outlines?: string; label: string };

// Where Edit event offers a setting. Required, so a new setting can't be left out of Edit event.
export type EditPlace =
  | OnPart
  | { in: "gap"; title: string; hint: string }
  | { in: "under-header"; label: string; swatch?: Child }
  | { in: "more"; group: "join" | "guests" | "event"; switches?: SettingSwitch[] };

// One setting of an event. The Look and Settings pages list it as a row, and Edit event offers it on the event page.
export type Setting = {
  sheet: string;
  icon: SafeHtml;
  title: string;
  hint: string;
  value: Child;
  id?: string;
  isPaidOnly?: boolean;
  isDestructive?: boolean;
  isHidden?: boolean;
  edit: EditPlace;
};
