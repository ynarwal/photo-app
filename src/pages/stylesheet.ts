import { LANDING_DEMO_CSS } from "./landing-demo-styles";
import { LANDING_CSS } from "./landing-styles";
import { SHARED_CSS } from "./styles";

// FNV-1a: a short sync hash is enough to change a name whenever the text changes.
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

let stylesheetPath = `/assets/styles.${hashText(SHARED_CSS)}.css`;

// src/index.ts passes the shared CSS plus every feature's CSS before any page renders, since only it may read the registry.
export function setStylesheet(css: string): string {
  stylesheetPath = `/assets/styles.${hashText(css)}.css`;
  return stylesheetPath;
}

export function stylesheetUrl(): string {
  return stylesheetPath;
}

export function stylesheetLink(): string {
  return `<link rel="stylesheet" href="${stylesheetPath}">`;
}

// The marketing pages' rules are nearly half of all our CSS, so guests and hosts don't wait for them.
export const MARKETING_CSS = LANDING_CSS + LANDING_DEMO_CSS;
export const MARKETING_STYLESHEET_URL = `/assets/marketing.${hashText(MARKETING_CSS)}.css`;

export function marketingStylesheetLinks(): string {
  return `${stylesheetLink()}<link rel="stylesheet" href="${MARKETING_STYLESHEET_URL}">`;
}
