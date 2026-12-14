import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import { BACK_ICON } from "./icons";
import { photoCount } from "./html";
import { WRAPPERS } from "./wrapper";

export const HOST_THEME_COLOUR = WRAPPERS.cobalt.fill;

export function AppBar({ title, right, count, dateline, lastPhoto }: { title: string; right?: Child; count?: number; dateline?: string; lastPhoto?: string | null }) {
  return (
    <header class="appbar">
      {right ? null : (
        <a class="back" href="/host" aria-label="Your events">
          {raw(BACK_ICON)}
        </a>
      )}
      <h1>{title}</h1>
      {count === undefined ? null : (
        <span class="counter" role="img" aria-label={photoCount(count)}>
          {String(count).padStart(3, "0")}
        </span>
      )}
      {dateline ? <p class="dateline">{dateline}</p> : null}
      {lastPhoto ? <p class="last-photo">{lastPhoto}</p> : null}
      {right}
    </header>
  );
}
