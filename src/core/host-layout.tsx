import type { Child } from "hono/jsx";
import { BACK_ICON } from "../icons";
import { homeLink, photoCount, raw, THEME_DARK } from "./html";

export const HOST_THEME_COLOUR = THEME_DARK;

type BackLink = { href: string; label: string };
type AppBarProps = { title: string; back?: BackLink; beforeTitle?: Child; right?: Child; count?: number; dateline?: string; lastPhoto?: string | null };

export const BACK_TO_EVENTS: BackLink = { href: "/host", label: "Your events" };

export function HostMain({ children }: { children: Child }) {
  return (
    <main id="main" tabindex={-1}>
      {children}
    </main>
  );
}

export function AppBar({ title, back, beforeTitle, right, count, dateline, lastPhoto }: AppBarProps) {
  return (
    <>
      <a class="skip-link" href="#main">
        Skip to content
      </a>
      <header class="appbar">
        {back ? (
          <a class="back" href={back.href}>
            {raw(BACK_ICON)}
            <span>{back.label}</span>
          </a>
        ) : null}
        {beforeTitle}
        <h1>{title}</h1>
        {back ? null : raw(homeLink())}
        {count === undefined ? null : (
          <span class="counter" role="img" aria-label={photoCount(count)}>
            {String(count).padStart(3, "0")}
            <span class="count-word" aria-hidden="true">
              {count === 1 ? "photo" : "photos"}
            </span>
          </span>
        )}
        {dateline ? <p class="dateline">{dateline}</p> : null}
        {lastPhoto ? <p class="last-photo">{lastPhoto}</p> : null}
        {right}
      </header>
    </>
  );
}
