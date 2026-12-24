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

export type Stylesheet = { css: string; hash: string };

let current: Stylesheet = { css: SHARED_CSS, hash: hashText(SHARED_CSS) };

// src/index.ts passes the shared CSS plus every feature's CSS before any page renders, since only it may read the registry.
export function setStylesheet(css: string): string {
  current = { css, hash: hashText(css) };
  return stylesheetUrl();
}

export function stylesheet(): Stylesheet {
  return current;
}

export function stylesheetUrl(): string {
  return `/assets/styles.${current.hash}.css`;
}

export function stylesheetLink(): string {
  return `<link rel="stylesheet" href="${stylesheetUrl()}">`;
}

// The marketing pages' rules are nearly half of all our CSS, so guests and hosts don't wait for them.
export const MARKETING_CSS = LANDING_CSS + LANDING_DEMO_CSS;
export const MARKETING_STYLESHEET_URL = `/assets/marketing.${hashText(MARKETING_CSS)}.css`;

export function marketingStylesheetLinks(): string {
  return `${stylesheetLink()}<link rel="stylesheet" href="${MARKETING_STYLESHEET_URL}">`;
}
