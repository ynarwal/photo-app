import type { Child } from "hono/jsx";
import { BACK_ICON } from "../icons";
import { CONTACT_ADDRESS, homeLink, photoCount, raw, THEME_DARK } from "./html";

export const HOST_THEME_COLOUR = THEME_DARK;

type BackLink = { href: string; label: string };
type AppBarProps = { title: string; back?: BackLink; beforeTitle?: Child; right?: Child; count?: number; dateline?: string; lastPhoto?: string | null };

export const HOST_LAYOUT_CSS = `
.host-footer { display: flex; flex-wrap: wrap; column-gap: var(--space-lg); margin-top: var(--space-xl); padding-top: var(--space-sm); border-top: 1px solid var(--hairline); }
.host-footer a { display: inline-flex; align-items: center; min-width: 44px; min-height: 44px; color: var(--faint); font: 400 13px/1.5 var(--font); text-decoration: none; }
.host-footer a:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
@media (hover: hover) { .host-footer a:hover { color: var(--fg); } }
@media print { .host-footer { display: none; } }
`;

export const BACK_TO_EVENTS: BackLink = { href: "/host", label: "Your events" };

export function HostMain({ children }: { children: Child }) {
  return (
    <>
      <main id="main" tabindex={-1}>
        {children}
      </main>
      <footer class="host-footer">
        <a href={`mailto:${CONTACT_ADDRESS}`}>Help</a>
        <a href="/pricing">Pricing</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </footer>
    </>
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
