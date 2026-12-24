import { find } from "../../../../client/dom/find";
import { SITE_FILE_FIELDS, type SiteFileField } from "../../../../core/site-setup";
import { COLOUR_PATTERN, CORNERS, HEADER_STYLES } from "../../../../core/theme";
import { ALBERT_FONT_STACK } from "../../../../fonts";
import { MODES, headerBackground, previewCss, previewPalette, themeFromForm, type ThemeFiles } from "../../theme-form";
import { checkFile, fileErrors, filesAfter, shownUrl, type FileChange } from "../_look-files";

export function setUpLook(form: HTMLFormElement): void {
  const live: ThemeFiles = JSON.parse(form.dataset.liveFiles ?? "{}");
  const base = form.dataset.files ?? "";
  const changes = new Map<SiteFileField, FileChange>();
  const mocks = find(form, ".mocks");
  const errorList = find(form, "#theme-errors");

  function read(name: string): string {
    const value = new FormData(form).get(name);
    return typeof value === "string" ? value : "";
  }

  function currentErrors(): string[] {
    const theme = themeFromForm(read, filesAfter(live, changes));
    return [...fileErrors(changes), ...(theme.ok ? [] : theme.errors)];
  }

  function showErrors(errors: string[]): void {
    const isShown = errors.join("\n") === [...errorList.children].map((item) => item.textContent).join("\n");
    if (isShown) return;
    errorList.replaceChildren(
      ...errors.map((error) => {
        const item = document.createElement("li");
        item.textContent = error;
        return item;
      }),
    );
  }

  function showMocks(): void {
    const corners = CORNERS.find((name) => name === read("corners")) ?? "soft";
    const header = HEADER_STYLES.find((name) => name === read("header")) ?? "rule";
    const logo = shownUrl("logo", live, changes, base);
    const photo = header === "image" ? shownUrl("headerImage", live, changes, base) : null;
    for (const mode of MODES) {
      const mock = find(mocks, `[data-mode="${mode}"]`);
      const palette = previewPalette(read, mode);
      if (palette) find(mock, ".screen").style.cssText = previewCss(palette, corners);
      mock.dataset.header = header;
      find(mock, ".top").style.backgroundImage = photo === null ? "" : headerBackground(photo);
      const image = find(mock, ".top img", HTMLImageElement);
      image.hidden = logo === null;
      if (logo !== null) image.src = logo;
    }
  }

  function showSavedFont(field: SiteFileField): void {
    if (field === "headingFont") mocks.style.removeProperty("--mock-heading");
    if (field === "bodyFont") mocks.style.removeProperty("--mock-body");
  }

  function showFile(field: SiteFileField): void {
    const row = find(form, `[data-field="${field}"]`);
    const change = changes.get(field);
    const line = find(row, ".field-error");
    line.textContent = change?.kind === "refused" ? change.errors.join(" ") : "";
    line.hidden = change?.kind !== "refused";
    const isFont = field === "headingFont" || field === "bodyFont";
    const url = shownUrl(field, live, changes, base);
    const tile = isFont || url === null ? document.createElement("span") : new Image();
    if (tile instanceof HTMLImageElement) {
      tile.src = url ?? "";
      tile.alt = "";
    } else {
      tile.className = "no-file";
      tile.textContent = url !== null ? "Own font" : isFont ? "Our font" : "None";
    }
    row.firstElementChild?.replaceWith(tile);
  }

  // The page's policy blocks fonts from blob: addresses, so a new font is loaded from its bytes.
  async function showNewFont(field: "headingFont" | "bodyFont", bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    const family = `Unsaved ${field} ${performance.now()}`;
    document.fonts.add(await new FontFace(family, bytes, { weight: "100 900" }).load());
    mocks.style.setProperty(field === "headingFont" ? "--mock-heading" : "--mock-body", `"${family}", ${ALBERT_FONT_STACK}`);
  }

  function refresh(): void {
    form.dataset.edited = "";
    showMocks();
    showErrors(currentErrors());
  }

  async function takeFile(field: SiteFileField, input: HTMLInputElement): Promise<void> {
    const [file] = input.files ?? [];
    const remove = form.querySelector<HTMLInputElement>(`[name="${field}-remove"]`);
    if (!file) {
      changes.delete(field);
      showSavedFont(field);
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const change = checkFile(field, file.name, bytes, URL.createObjectURL(file));
      changes.set(field, change);
      if (remove) remove.checked = false;
      const isFont = field === "headingFont" || field === "bodyFont";
      if (isFont && change.kind === "chosen") await showNewFont(field, bytes).catch(() => changes.set(field, { kind: "refused", errors: [`${field}: the browser can’t read ${file.name}.`] }));
    }
    showFile(field);
    refresh();
  }

  function removeFile(field: SiteFileField, isRemoved: boolean): void {
    find(form, `#${field}`, HTMLInputElement).value = "";
    if (isRemoved) changes.set(field, { kind: "removed" });
    else changes.delete(field);
    showSavedFont(field);
    if (isRemoved && field === "headingFont") mocks.style.setProperty("--mock-heading", "var(--mock-body)");
    if (isRemoved && field === "bodyFont") mocks.style.setProperty("--mock-body", ALBERT_FONT_STACK);
    showFile(field);
    refresh();
  }

  function matchColour(input: HTMLInputElement): void {
    const picked = input.dataset.colour;
    if (picked !== undefined) {
      find(form, `[name="${picked}"]`, HTMLInputElement).value = input.value;
      return;
    }
    const picker = form.querySelector<HTMLInputElement>(`[data-colour="${input.name}"]`);
    if (picker && COLOUR_PATTERN.test(input.value)) picker.value = input.value.toLowerCase();
  }

  for (const field of SITE_FILE_FIELDS) {
    const input = find(form, `#${field}`, HTMLInputElement);
    input.addEventListener("change", () => void takeFile(field, input));
    const remove = form.querySelector<HTMLInputElement>(`[name="${field}-remove"]`);
    remove?.addEventListener("change", () => removeFile(field, remove.checked));
  }

  form.addEventListener("input", (event) => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type === "file" || event.target.type === "checkbox") return;
    matchColour(event.target);
    refresh();
  });

  form.addEventListener("submit", (event) => {
    const errors = currentErrors();
    if (errors.length > 0) {
      event.preventDefault();
      showErrors(errors);
      errorList.focus();
      return;
    }
    delete form.dataset.edited;
    find(form, ".publish button", HTMLButtonElement).disabled = true;
  });

  // The page's other forms reload it, which would lose a look that isn't published yet.
  addEventListener("beforeunload", (event) => {
    if (form.dataset.edited !== undefined) event.preventDefault();
  });
}
