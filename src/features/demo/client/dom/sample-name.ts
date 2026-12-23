import { byId, find } from "../../../../client/dom/find";

const EMPTY_NAME = "Please enter your name.";

// The sheet's own form would send the name, so it goes through the page's other name form, which doesn't.
export function setUpSampleName(onRename: (name: string) => void): void {
  const sheet = byId("me-sheet", HTMLDialogElement);

  function rename(form: HTMLFormElement): void {
    const input = find(form, "input[name=name]", HTMLInputElement);
    const name = input.value.trim();
    input.setCustomValidity(name ? "" : EMPTY_NAME);
    input.addEventListener("input", () => input.setCustomValidity(""), { once: true });
    if (!input.reportValidity()) return;
    byId("name-input", HTMLInputElement).value = name;
    sheet.close();
    byId("name-form", HTMLFormElement).requestSubmit();
  }

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !new URL(form.action).pathname.startsWith("/e/")) return;
    event.preventDefault();
    if (sheet.contains(form)) rename(form);
  }, { capture: true });
  document.addEventListener("guest-named", () => {
    onRename(byId("name-input", HTMLInputElement).value.trim());
    document.dispatchEvent(new Event("comments-changed"));
  });
}
