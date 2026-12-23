import { find } from "../../../../client/dom/find";

const FOCUS_ATTRIBUTES = ["id", "aria-labelledby", "aria-label", "name"];
const servedHtml = new Map<string, string>();

// Finds the same control again after its sheet is redrawn.
export function sameControl(element: Element | null): string | null {
  for (const name of FOCUS_ATTRIBUTES) {
    const value = element?.getAttribute(name);
    if (value) return `[${name}="${CSS.escape(value)}"]`;
  }
  return null;
}

function redraw(sheet: HTMLDialogElement, served: HTMLDialogElement): void {
  const { scrollTop } = sheet;
  sheet.replaceChildren(...served.childNodes);
  sheet.scrollTop = scrollTop;
}

// Only the sheets the server drew differently change, so an open sheet stays open and the notifications script keeps its button.
export function showSheets(container: HTMLElement, served: ParentNode, onNew: (sheet: HTMLDialogElement) => void): void {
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
    } else if (servedHtml.get(sheet.id) !== html) redraw(shown, sheet);
    servedHtml.set(sheet.id, html);
  }
  document.dispatchEvent(new Event("settings-refreshed"));
}

export function openSheets(): HTMLDialogElement[] {
  return [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")];
}

// Back to the control that opened the sheet, which may have been drawn again since.
export function focusOpener(sheetId: string): void {
  const openers = `[data-sheet="${sheetId}"]`;
  const behind = openSheets().at(-1);
  const opener = behind ? behind.querySelector<HTMLElement>(openers) : document.querySelector<HTMLElement>(`.edit-only${openers}, .edit-only ${openers}`);
  opener?.focus();
}

export function showError(form: HTMLFormElement, message: string): void {
  clearError(form);
  const error = document.createElement("p");
  error.className = "error";
  error.setAttribute("role", "alert");
  error.textContent = message;
  form.after(error);
  error.scrollIntoView({ block: "nearest" });
}

export function clearError(form: HTMLFormElement): void {
  form.parentElement?.querySelector(":scope > .error")?.remove();
}

export function focusAgain(sheet: HTMLDialogElement, control: string | null): void {
  if (sheet.contains(document.activeElement) && document.activeElement !== sheet) return;
  const again = control ? sheet.querySelector<HTMLElement & { disabled?: boolean }>(control) : null;
  const canFocus = again !== null && !again.disabled;
  (canFocus ? again : find(sheet, ".sheet-close")).focus();
}
