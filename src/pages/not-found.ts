import { wordmark } from "../core/safe-html";
import { stylesheetLink } from "./stylesheet";

export const NOT_FOUND_LABEL = "Link not working";

export const NOT_FOUND_EXPLANATION = "This link may be old or mistyped. Ask the host for the current link or QR code.";

export function messagePage(title: string, label: string, explanation: string, action = `<a class="home" href="/">Go to the home page</a>`): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex">
${stylesheetLink()}
<style>
body.not-found { --pad: var(--space-md); max-width: none; padding: 0 0 16px; }
.not-found .band { display: flex; align-items: center; height: calc(56px + env(safe-area-inset-top)); margin: 0; padding: env(safe-area-inset-top) var(--pad) 0; background: var(--material); -webkit-backdrop-filter: saturate(180%) blur(20px); backdrop-filter: saturate(180%) blur(20px); border-bottom: 1px solid var(--hairline); }
.not-found main { max-width: 28rem; margin: 48px auto 0; padding-inline: var(--pad); }
.not-found .label { display: flex; align-items: center; gap: 10px; margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.25 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
.not-found .label::before { content: ""; flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--danger-text); }
.not-found p { margin: 0; color: var(--muted); line-height: 1.6; text-wrap: pretty; }
.not-found .home { display: flex; width: 100%; border: 0; font: 600 17px/1 var(--font); letter-spacing: -0.011em; cursor: pointer; align-items: center; justify-content: center; min-height: 52px; margin-top: var(--space-xl); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); text-decoration: none; }
</style>
</head>
<body class="not-found">
<header class="band">${wordmark()}</header>
<main>
<p class="label">${label}</p>
<p>${explanation}</p>
${action}
</main>
</body>
</html>`;
}

export function notFoundPage(): string {
  return messagePage("Link not working", NOT_FOUND_LABEL, NOT_FOUND_EXPLANATION);
}

export function offlinePage(): string {
  return messagePage("You’re offline", "You’re offline", "Your photos will upload when you’re back online and open the event again.");
}
