import { find } from "../../../../client/dom/find";
import { fromServer } from "../../../../client/dom/server-html";
import type { Field } from "../_drafts";
import { fieldsOf, formKey, keepDrafts } from "./drafts";

const FOCUS_ATTRIBUTES = ["id", "aria-labelledby", "aria-label", "name"];
const servedHtml = new Map<string, string>();

export function sameControl(element: Element | null): string | null {
  for (const name of FOCUS_ATTRIBUTES) {
    const value = element?.getAttribute(name);
    if (value) return `[${name}="${CSS.escape(value)}"]`;
  }
  return null;
}

function redraw(sheet: HTMLDialogElement, served: HTMLDialogElement): void {
  const { scrollTop } = sheet;
  keepDrafts(sheet, () => sheet.replaceChildren(...served.childNodes));
  sheet.scrollTop = scrollTop;
}

export function formLike(form: HTMLFormElement, root: ParentNode): HTMLFormElement | null {
  return [...root.querySelectorAll("form")].find((one) => formKey(one) === formKey(form)) ?? null;
}

export function servedFields(sheetId: string, form: HTMLFormElement): Field[] {
  const served = formLike(form, fromServer(servedHtml.get(sheetId) ?? ""));
  return served ? fieldsOf(served) : [];
}

// The notifications script holds on to its button, so a sheet that didn't change is left alone, unless its own form was just saved.
export function showSheets(container: HTMLElement, served: ParentNode, justSaved: Set<string>, onNew: (sheet: HTMLDialogElement) => void): void {
  const sheets = [...served.querySelectorAll<HTMLDialogElement>("dialog.sheet")];
  const names = new Set(sheets.map((sheet) => sheet.id));
  for (const old of container.querySelectorAll<HTMLDialogElement>("dialog.sheet")) {
    if (names.has(old.id)) continue;
    old.close();
    old.remove();
    servedHtml.delete(old.id);
  }
  for (const sheet of sheets) {
    const html = sheet.innerHTML;
    const shown = container.querySelector<HTMLDialogElement>(`#${sheet.id}`);
    if (!shown) {
      container.append(sheet);
      sheet.dispatchEvent(new Event("sheet-added", { bubbles: true }));
      onNew(sheet);
    } else if (servedHtml.get(sheet.id) !== html || justSaved.has(sheet.id)) redraw(shown, sheet);
    servedHtml.set(sheet.id, html);
  }
  document.dispatchEvent(new Event("settings-refreshed"));
}

export function openSheets(): HTMLDialogElement[] {
  return [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")];
}

export function focusOpener(sheetId: string): void {
  const openers = `[data-sheet="${sheetId}"]`;
  const behind = openSheets().at(-1);
  const opener = behind ? behind.querySelector<HTMLElement>(openers) : document.querySelector<HTMLElement>(`.edit-only${openers}, .edit-only ${openers}`);
  (opener ?? behind?.querySelector<HTMLElement>(".sheet-close"))?.focus({ preventScroll: true });
}

// The buttons that open sheets are made again each time the page is drawn, and sit inside parts of it that are replaced.
export function keepOpenerFocused(draw: () => void): void {
  const focused = document.activeElement?.closest<HTMLElement>(".edit-only[data-sheet], .edit-only [data-sheet]")?.dataset.sheet;
  draw();
  if (focused) focusOpener(focused);
}

// With more than one, the message doesn't say which field it is about.
export function onlyTextField(form: HTMLFormElement): HTMLElement | null {
  const [field, ...others] = form.querySelectorAll<HTMLElement>('input:not([type="hidden"], [type="checkbox"], [type="radio"]), textarea');
  return field && others.length === 0 ? field : null;
}

export function showError(form: HTMLFormElement, message: string): void {
  clearError(form);
  const error = document.createElement("p");
  error.className = "error";
  error.setAttribute("role", "alert");
  error.textContent = message;
  form.after(error);
  error.scrollIntoView({ block: "nearest" });
  const field = onlyTextField(form);
  if (!field) return;
  error.id = `error-${formKey(form)}`;
  field.setAttribute("aria-describedby", error.id);
}

export function clearError(form: HTMLFormElement): void {
  form.parentElement?.querySelector(":scope > .error")?.remove();
  onlyTextField(form)?.removeAttribute("aria-describedby");
}

export function focusAgain(sheet: HTMLDialogElement, control: string | null, orElse?: HTMLElement | null): void {
  if (sheet.contains(document.activeElement) && document.activeElement !== sheet) return;
  const again = control ? sheet.querySelector<HTMLElement & { disabled?: boolean }>(control) : null;
  const canFocus = again !== null && !again.disabled;
  (canFocus ? again : (orElse ?? find(sheet, ".sheet-close"))).focus({ preventScroll: true });
}
