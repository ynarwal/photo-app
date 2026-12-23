import type { Child } from "hono/jsx";
import type { SafeHtml } from "./safe-html";

export type SettingSwitch = { path: string; field: string; title: string; hint: string; isOn: boolean };

// `covers` finds the part to tap, and `outlines` the pieces of it to outline when that isn't all of it.
export type OnPart = { in: "part"; covers: string; outlines?: string; label: string };

export type EditPlace =
  | OnPart
  | { in: "gap"; title: string; hint: string }
  | { in: "under-header"; label: string; swatch?: Child }
  | { in: "more"; group: "join" | "guests" | "event"; switches?: SettingSwitch[] };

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
