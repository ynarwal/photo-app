import { describe, expect, it } from "vitest";
import { STARTING_THEME, filesOf, formOf, headerBackground, previewCss, previewPalette, themeFromForm, type ReadField } from "../src/features/admin/theme-form";
import { checkFile, fileErrors, filesAfter, shownUrl, type FileChange } from "../src/features/admin/client/_look-files";
import type { SiteFileField } from "../src/core/site-setup";

const NAMED = { ...STARTING_THEME, appName: "Acme Photos" };
const SAVED = { ...filesOf(NAMED), logo: "logo-aaaaaaaa.png", headerImage: "header-aaaaaaaa.jpg" };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function edited(changes: Record<string, string>): ReadField {
  const read = formOf(NAMED);
  return (name) => changes[name] ?? read(name);
}

describe("the look form", () => {
  it("starts from colours that pass every check, and reads back the theme it shows", () => {
    expect(themeFromForm(formOf(NAMED), filesOf(NAMED))).toEqual({ ok: true, theme: NAMED });
  });

  it("keeps the header photo only while the header shows it", () => {
    const photo = themeFromForm(edited({ header: "image" }), SAVED);
    const filled = themeFromForm(edited({ header: "filled" }), SAVED);
    expect(photo.ok && photo.theme.headerImage).toBe("header-aaaaaaaa.jpg");
    expect(filled.ok && filled.theme.headerImage).toBeNull();
  });

  it("previews complete colours, and nothing while one is half typed", () => {
    expect(previewPalette(edited({ "light.brand": "#0b3d91" }), "light")?.brand).toBe("#0b3d91");
    expect(previewPalette(edited({ "light.brand": "#0b3" }), "light")).toBeNull();
  });

  it("gives the preview the variables guests' pages use", () => {
    const css = previewCss(NAMED.colours.dark, "round");
    expect(css).toContain("--bg: #0f0f0f;");
    expect(css).toContain("--radius-button: 999px;");
    expect(headerBackground("/a.jpg")).toContain('var(--theme-brand) 75%, transparent)), url("/a.jpg")');
  });
});

describe("files chosen but not published", () => {
  it("are read by their contents, whatever their name says", () => {
    const starts: [string, number[]][] = [
      ["a.png", [...PNG]],
      ["a.jpg", [0xff, 0xd8, 0xff]],
      ["a.jpeg", [0xff, 0xd8, 0xff]],
      ["a.gif", [0x47, 0x49, 0x46, 0x38]],
      ["a.webp", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]],
    ];
    for (const [name, bytes] of starts) {
      expect([name, checkFile("logo", name, new Uint8Array(bytes), "").kind]).toEqual([name, "chosen"]);
      expect([name, checkFile("logo", name, new Uint8Array([1, 2, 3]), "").kind]).toEqual([name, "refused"]);
    }
    const cutShort = checkFile("headerImage", "a.jpg", new Uint8Array([0xff, 0xd8, 0xff]), "");
    expect(cutShort).toEqual({ kind: "refused", errors: ["headerImage: a.jpg is not a JPG image."] });
    for (const name of ["a.jpg", "a.jpeg"]) {
      expect(checkFile("headerImage", name, PNG, "")).toEqual({ kind: "refused", errors: [`headerImage: ${name} is not a ${name.slice(2).toUpperCase()} image.`] });
    }
  });

  it("stand in for the saved ones in the checks and the preview", () => {
    const logo = checkFile("logo", "new.png", PNG, "blob:new");
    const changes = new Map<SiteFileField, FileChange>([["logo", logo], ["headerImage", { kind: "removed" }]]);
    expect(filesAfter(SAVED, changes)).toEqual({ ...SAVED, logo: "logo-00000000.png", headerImage: null });
    expect(shownUrl("logo", SAVED, changes, "/files/")).toBe("blob:new");
    expect(shownUrl("headerImage", SAVED, changes, "/files/")).toBeNull();
    expect(shownUrl("icon", SAVED, changes, "/files/")).toBeNull();
    expect(fileErrors(changes)).toEqual([]);
  });

  it("are refused with the reason, and leave the saved one in place", () => {
    const changes = new Map([["logo" as const, checkFile("logo", "notes.txt", PNG, "blob:x")]]);
    expect(fileErrors(changes)).toEqual(["logo: notes.txt must end in .png, .jpg, .jpeg, .gif, .webp."]);
    expect(filesAfter(SAVED, changes)).toEqual(SAVED);
    expect(shownUrl("logo", SAVED, changes, "/files/")).toBe("/files/logo-aaaaaaaa.png");
  });
});
