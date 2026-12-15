import { trusted } from "../core/html";
import { STYLES } from "./styles";

export const NOT_FOUND_LABEL = "Link not working";

const NOT_FOUND_EXPLANATION = "This link may be old or mistyped. Ask the host for the current link or QR code.";

function messagePage(title: string, label: string, explanation: string, action = `<a class="home" href="/">Go to the home page</a>`): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex">
${STYLES}
<style>
body.not-found { --pad: max(var(--space-md), calc((100% - var(--column)) / 2 + var(--space-md))); max-width: none; padding: 0 0 16px; }
.not-found .band { margin: 0; padding: calc(16px + env(safe-area-inset-top)) var(--pad) 16px; background: var(--wrapper-cobalt); color: var(--print-white); border-bottom: 3px solid var(--wrapper-cobalt-deep); font: 800 1.375rem/1.1 var(--font-wrapper); letter-spacing: 0.02em; text-transform: uppercase; }
.not-found main { margin-inline: var(--pad); }
.not-found .label { margin: var(--space-xl) 0 var(--space-sm); color: var(--void-red); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
.not-found p { margin: 0; }
.not-found .home { display: flex; width: 100%; border: 0; font: 700 1rem/1 var(--font-wrapper); cursor: pointer; align-items: center; justify-content: center; min-height: 48px; margin-top: var(--space-lg); border-radius: 999px; background: var(--wrapper-cobalt); color: var(--print-white); text-decoration: none; font-weight: 700; }
</style>
</head>
<body class="not-found">
<header class="band">Photos</header>
<main>
<p class="label">${label}</p>
<p>${explanation}</p>
${action}
</main>
</body>
</html>`;
}

export const NOT_FOUND_PAGE = messagePage("Link not working", NOT_FOUND_LABEL, NOT_FOUND_EXPLANATION);

// Built per call: `trusted` lives in html.ts, which imports this file.
export function errorPage(): string {
  const reload = `<button class="home" type="button" onclick="${trusted("location.reload()")}">Reload</button>`;
  return messagePage("Something went wrong", "Something went wrong", "Try again in a moment.", reload);
}

export const OFFLINE_PAGE = messagePage("You’re offline", "You’re offline", "Your photos will upload when you’re back online.");
