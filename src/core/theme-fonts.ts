import { ALBERT_FONT_STACK, ALUMNI_FONT_STACK } from "../fonts";

const HEADING_FAMILY = "Site Heading";
const BODY_FAMILY = "Site Body";

// A theme's font files, as `src/core/theme.ts` parses them. Null keeps ours.
type ThemeFonts = { siteId: number; theme: { headingFont: string | null; bodyFont: string | null } };

// Under the site's path, like its icon, so the screens a guest sees before getting in can load it too.
export function themeFontUrl(siteId: number, file: string): string {
  return `/site-fonts/${siteId}/${file}`;
}

function fontFace(family: string, url: string): string {
  const format = url.endsWith(".woff2") ? "woff2" : "woff";
  return `@font-face { font-family: "${family}"; src: url("${url}") format("${format}"); font-weight: 100 900; font-style: normal; font-display: swap; }`;
}

// The company's fonts in place of ours, with ours behind them for when one fails to load. Pages that use --font and
// --font-display pick them up, and the body and every heading and wordmark take them whatever font their own rule names.
export function themeFontCss({ siteId, theme }: ThemeFonts): string {
  const rules: string[] = [];
  if (theme.bodyFont) {
    rules.push(fontFace(BODY_FAMILY, themeFontUrl(siteId, theme.bodyFont)));
    rules.push(`html:root { --font: "${BODY_FAMILY}", ${ALBERT_FONT_STACK}; }`);
    rules.push("html body { font-family: var(--font); }");
  }
  if (theme.headingFont) {
    rules.push(fontFace(HEADING_FAMILY, themeFontUrl(siteId, theme.headingFont)));
    rules.push(`html:root { --font-display: "${HEADING_FAMILY}", ${ALUMNI_FONT_STACK}; }`);
    rules.push(`html :is(h1, h2, h3, .wordmark) { font-family: "${HEADING_FAMILY}", var(--font, ${ALBERT_FONT_STACK}) !important; }`);
  }
  return rules.join("\n");
}
