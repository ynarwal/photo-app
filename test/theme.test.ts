import { describe, expect, it } from "vitest";
import { contrastRatio, mixColours } from "../src/core/colour";
import { parseTheme, parseThemeJson, themeCss, themeCssFile, themeIconUrl, type Theme } from "../src/core/theme";
import { ALBERT_FONT_STACK, ALUMNI_FONT_STACK } from "../src/fonts";

const LIGHT = { background: "#FFFFFF", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" };
const DARK = { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" };
const VALID = { appName: "  Acme Photos ", colours: { light: LIGHT, dark: DARK }, corners: "round", header: "filled", logo: "acme-logo.png" };

function errorsOf(value: unknown): string[] {
  const parsed = parseTheme(value);
  if (parsed.ok) throw new Error("expected the theme to be refused");
  return parsed.errors;
}

function themeOf(value: unknown): Theme {
  const parsed = parseTheme(value);
  if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
  return parsed.theme;
}

function withColours(mode: "light" | "dark", changes: Record<string, unknown>) {
  const palettes = { light: LIGHT, dark: DARK };
  return { ...VALID, colours: { ...palettes, [mode]: { ...palettes[mode], ...changes } } };
}

describe("parseTheme", () => {
  it("turns a valid theme into a Theme, trimming the name and lower-casing colours", () => {
    expect(themeOf(VALID)).toEqual({
      appName: "Acme Photos",
      colours: { light: { ...LIGHT, background: "#ffffff" }, dark: DARK },
      corners: "round",
      header: "filled",
      logo: "acme-logo.png",
      icon: null,
      preview: null,
      headingFont: null,
      bodyFont: null,
      privacyUrl: null,
    });
  });

  it("takes a theme without a logo", () => {
    const { logo: _, ...noLogo } = VALID;
    expect(themeOf(noLogo).logo).toBeNull();
    expect(themeOf({ ...VALID, logo: null }).logo).toBeNull();
  });

  it("takes an app icon as a PNG file name only, and none keeps ours", () => {
    expect(themeOf({ ...VALID, icon: "icon-ab12cd34.png" }).icon).toBe("icon-ab12cd34.png");
    expect(themeOf({ ...VALID, icon: null }).icon).toBeNull();
    const refused = 'icon: give a file name like "icon.png": lower-case letters, digits, - and _, ending in .png.';
    for (const icon of ["icon.jpg", "icon.svg", "Icon.png", "../icon.png", "", 3]) {
      expect(errorsOf({ ...VALID, icon })).toEqual([refused]);
    }
  });

  it("links a company's icon under its site's path, and nothing when it has none", () => {
    expect(themeIconUrl(7, { ...themeOf(VALID), icon: "icon-ab12cd34.png" })).toBe("/site-icons/7/icon-ab12cd34.png");
    expect(themeIconUrl(7, themeOf(VALID))).toBeNull();
    expect(themeIconUrl(7, null)).toBeNull();
  });

  it("takes a link preview image as a PNG or JPEG file name only, and none shows no image", () => {
    for (const preview of ["preview-ab12cd34.png", "preview-ab12cd34.jpg", "preview-ab12cd34.jpeg"]) {
      expect(themeOf({ ...VALID, preview }).preview).toBe(preview);
    }
    expect(themeOf({ ...VALID, preview: null }).preview).toBeNull();
    const refused = 'preview: give a file name like "preview.png": lower-case letters, digits, - and _, ending in .png, .jpg or .jpeg.';
    for (const preview of ["preview.webp", "preview.svg", "Preview.png", "../preview.png", "", 3]) {
      expect(errorsOf({ ...VALID, preview })).toEqual([refused]);
    }
  });

  it("takes the company's privacy policy as an https address only", () => {
    expect(themeOf({ ...VALID, privacyUrl: "https://acme.test/privacy" }).privacyUrl).toBe("https://acme.test/privacy");
    expect(themeOf({ ...VALID, privacyUrl: null }).privacyUrl).toBeNull();
    const refused = "privacyUrl: give the company's privacy policy as an https:// address of at most 500 characters.";
    for (const privacyUrl of ["http://acme.test/privacy", "javascript:alert(1)", "acme.test/privacy", "https://user:pw@acme.test/", `https://acme.test/${"a".repeat(500)}`, 3]) {
      expect(errorsOf({ ...VALID, privacyUrl })).toEqual([refused]);
    }
  });

  it("refuses anything but an object", () => {
    for (const value of [null, "theme", 3, [VALID]]) {
      expect(errorsOf(value)).toEqual(["The theme must be an object with appName, colours, corners, header, logo, icon, preview, headingFont, bodyFont, privacyUrl."]);
    }
  });

  it("refuses fields a theme doesn't have yet, such as a fonts object", () => {
    expect(errorsOf({ ...VALID, fonts: { heading: "Inter" } })).toEqual(["fonts: not part of a theme. Use appName, colours, corners, header, logo, icon, preview, headingFont, bodyFont, privacyUrl."]);
  });

  it("takes a heading and a body font as WOFF2 or WOFF file names only, and none keeps ours", () => {
    for (const font of ["font-ab12cd34.woff2", "font-ab12cd34.woff"]) {
      expect(themeOf({ ...VALID, headingFont: font }).headingFont).toBe(font);
      expect(themeOf({ ...VALID, bodyFont: font }).bodyFont).toBe(font);
    }
    expect(themeOf({ ...VALID, headingFont: null, bodyFont: null })).toMatchObject({ headingFont: null, bodyFont: null });
    for (const font of ["font.ttf", "font.otf", "Font.woff2", "../font.woff2", "font.woff2) url(x", "", 3]) {
      expect(errorsOf({ ...VALID, headingFont: font })).toEqual(['headingFont: give a file name like "heading.woff2": lower-case letters, digits, - and _, ending in .woff2 or .woff.']);
    }
  });

  it("refuses a missing, empty, too long or control-character app name", () => {
    const { appName: _, ...noName } = VALID;
    for (const value of [noName, { ...VALID, appName: " " }, { ...VALID, appName: "x".repeat(41) }, { ...VALID, appName: "Acme\nPhotos" }]) {
      expect(errorsOf(value)).toEqual(["appName: give the app's name as text of 1 to 40 characters."]);
    }
    expect(themeOf({ ...VALID, appName: "x".repeat(40) }).appName).toHaveLength(40);
  });

  it("refuses corners and header styles it doesn't know", () => {
    expect(errorsOf({ ...VALID, corners: "pointy", header: "image" })).toEqual(['corners: use one of "square", "soft", "round".', 'header: use one of "rule", "filled".']);
  });

  it("refuses a logo name that could leave the site's folder or isn't an image it serves", () => {
    for (const logo of ["../other/logo.png", "logo.svg", "Logo.png", "logo", 7, ".png"]) {
      expect(errorsOf({ ...VALID, logo })).toEqual([
        'logo: give a file name like "logo.png": lower-case letters, digits, - and _, ending in .png, .jpg, .jpeg, .webp or .gif.',
      ]);
    }
  });

  it("names each colour that is missing, malformed or unknown", () => {
    const { mutedText: _, ...noMuted } = LIGHT;
    const errors = errorsOf({ ...VALID, colours: { light: { ...noMuted, brand: "blue", accent: "#000000" }, dark: DARK, sepia: {} } });
    expect(errors).toEqual([
      "colours.sepia: not part of a theme. Use light, dark.",
      "colours.light.accent: not part of a theme. Use background, text, mutedText, brand, onBrand.",
      'colours.light.mutedText: give a colour like "#1f4fd8".',
      'colours.light.brand: give a colour like "#1f4fd8".',
    ]);
  });

  it("asks for both modes", () => {
    expect(errorsOf({ ...VALID, colours: { light: LIGHT } })).toEqual(["colours.dark: give the background, text, mutedText, brand, onBrand colours."]);
    expect(errorsOf({ ...VALID, colours: "blue" })).toEqual(["colours: give light and dark colours."]);
  });

  it("refuses light text under 4.5:1 on its background, naming the pair and a close colour that passes", () => {
    const errors = errorsOf(withColours("light", { text: "#999999" }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^colours\.light: text #999999 on background #ffffff has a contrast of 2\.84:1, under 4\.5:1\. (#[0-9a-f]{6}) would pass\.$/);
    const suggestion = /(#[0-9a-f]{6}) would pass/.exec(errors[0] ?? "")?.[1] ?? "";
    expect(contrastRatio(suggestion, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(suggestion, "#ffffff")).toBeLessThan(4.7);
  });

  it("refuses dark on-brand text under 4.5:1 on the brand colour", () => {
    const errors = errorsOf(withColours("dark", { onBrand: "#ffffff" }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^colours\.dark: onBrand #ffffff on brand #ffcc00 has a contrast of 1\.\d\d:1, under 4\.5:1\. #[0-9a-f]{6} would pass\.$/);
  });

  it("refuses muted text that passes on the background but not on a surface made from it, without a suggestion", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    const errors = errorsOf(withColours("light", { mutedText: "#767676" }));
    expect(errors).toEqual([expect.stringMatching(/^colours\.light: mutedText #767676 on the raised surface #f1f1f1 \(background moved 6% toward text\) has a contrast of 4\.\d\d:1, under 4\.5:1\.$/)]);
  });

  it("refuses a background the app's own danger and live text can't be read on", () => {
    const light = { background: "#a0a0a0", text: "#000000", mutedText: "#000000", brand: "#0b3d91", onBrand: "#ffffff" };
    const errors = errorsOf({ ...VALID, colours: { light, dark: DARK } });
    expect(errors).toEqual([
      expect.stringMatching(/^colours\.light: the app's danger text #b23b1d on background #a0a0a0 has a contrast of [\d.]+:1, under 4\.5:1\.$/),
      expect.stringMatching(/^colours\.light: the app's live text #035d57 on background #a0a0a0 has a contrast of [\d.]+:1, under 4\.5:1\.$/),
    ]);
    const dark = { background: "#555555", text: "#ffffff", mutedText: "#ffffff", brand: "#ffcc00", onBrand: "#000000" };
    expect(errorsOf({ ...VALID, colours: { light: LIGHT, dark } })).toEqual([
      expect.stringMatching(/^colours\.dark: the app's danger text #f37e61 on background #555555/),
      expect.stringMatching(/^colours\.dark: the app's live text #8ed3cc on background #555555/),
    ]);
  });

  it("reports text that isn't JSON", () => {
    const parsed = parseThemeJson("{");
    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? [] : parsed.errors).toEqual([expect.stringMatching(/^The theme is not JSON: /)]);
    expect(parseThemeJson(JSON.stringify(VALID)).ok).toBe(true);
  });
});

describe("contrastRatio", () => {
  it("matches WCAG's figures", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });
});

describe("themeCss", () => {
  const theme = themeOf(VALID);

  it("sets the dark colours by default, the light ones for a light device and the dark ones on the viewer", () => {
    const css = themeCss({ siteId: 7, theme });
    expect(css).toContain("html:root { color-scheme: dark; --bg: #101820; --fg: #f2f2f2; --muted: #b8b8b8;");
    expect(css).toContain("@media (prefers-color-scheme: light) { html:root { color-scheme: light; --bg: #ffffff; --fg: #1b1b1b;");
    expect(css).toContain("html #viewer { --bg: #101820;");
    expect(css).toContain("--accent: #0b3d91; --accent-fg: #ffffff; --wrapper-cobalt: #0b3d91;");
    expect(css).toContain(`--raised: ${mixColours("#ffffff", "#1b1b1b", 0.06)};`);
  });

  it("rounds corners as the theme asks", () => {
    expect(themeCss({ siteId: 7, theme })).toContain("--radius-button: 999px; --radius-control: 16px; --radius-sheet: 28px;");
    expect(themeCss({ siteId: 7, theme: { ...theme, corners: "square" } })).toContain("--radius-button: 0; --radius-control: 0; --radius-sheet: 0;");
    expect(themeCss({ siteId: 7, theme: { ...theme, corners: "soft" } })).toContain("--radius-button: 3px; --radius-control: 8px; --radius-sheet: 20px;");
  });

  it("fills the header with the brand colour only when the theme asks, keeping the bottom bar's text colours", () => {
    expect(themeCss({ siteId: 7, theme })).toContain("html body.event #top::after { background: var(--theme-brand);");
    expect(themeCss({ siteId: 7, theme })).toContain("html body.event #top .actions { --fg: var(--theme-text);");
    expect(themeCss({ siteId: 7, theme: { ...theme, header: "rule" } })).not.toContain("#top");
  });

  it("names the stylesheet by its contents", () => {
    expect(themeCssFile({ siteId: 7, theme })).toMatch(/^[0-9a-f]{8}\.css$/);
    expect(themeCssFile({ siteId: 7, theme: { ...theme, corners: "soft" } })).not.toBe(themeCssFile({ siteId: 7, theme }));
  });

  it("loads the company's fonts from its own path, with ours behind them, and changes no font without them", () => {
    const withFonts = { ...theme, headingFont: "heading-ab12cd34.woff2", bodyFont: "body-ab12cd34.woff" };
    const css = themeCss({ siteId: 7, theme: withFonts });
    expect(css).toContain('@font-face { font-family: "Site Body"; src: url("/site-fonts/7/body-ab12cd34.woff") format("woff");');
    expect(css).toContain('@font-face { font-family: "Site Heading"; src: url("/site-fonts/7/heading-ab12cd34.woff2") format("woff2");');
    expect(css).toContain(`html:root { --font: "Site Body", ${ALBERT_FONT_STACK}; }`);
    expect(css).toContain(`html:root { --font-display: "Site Heading", ${ALUMNI_FONT_STACK}; }`);
    expect(css).toContain(`html :is(h1, h2, h3, .wordmark) { font-family: "Site Heading", var(--font, ${ALBERT_FONT_STACK}) !important; }`);
    expect(css).toContain("html body { font-family: var(--font); }");
    expect(themeCssFile({ siteId: 7, theme: withFonts })).not.toBe(themeCssFile({ siteId: 7, theme }));

    const bodyOnly = themeCss({ siteId: 7, theme: { ...theme, bodyFont: "body-ab12cd34.woff2" } });
    expect(bodyOnly).toContain('"Site Body"');
    expect(bodyOnly).not.toContain("Site Heading");
    expect(themeCss({ siteId: 7, theme })).not.toMatch(/font/);
  });
});
