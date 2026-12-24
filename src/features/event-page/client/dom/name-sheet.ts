import { byId, find } from "../../../../client/dom/find";
import { showToast } from "../../../../client/dom/toast";
import { readStored, writeStored } from "../../../../client/_stored";

type NameSheetParts = {
  config: { token: string; nameMax: number; guestCookie: string; guestCookieTtlS: number };
  shutter: HTMLElement;
  hasName(): boolean;
  onNamed(name: string): void;
};

// The last name used is kept on this device only, to pre-fill the next event.
const NAME_KEY = "guest-name";
const NO_NAME = "Please enter your name.";

// Asks for the guest's name, for whichever part of the page needs it. Everyone hears "guest-named" once it is given.
export function setUpNameSheet({ config, shutter, hasName, onNamed }: NameSheetParts) {
  const sheet = byId("name-sheet", HTMLDialogElement);
  const meSheet = byId("me-sheet", HTMLDialogElement);
  const form = byId("name-form", HTMLFormElement);
  const input = byId("name-input", HTMLInputElement);
  const error = byId("name-error");
  let afterName: (() => void) | null = null;
  let opener = shutter;
  let keeping: AbortController | null = null;

  function ask(title: string, then: (() => void) | null, openedBy: HTMLElement = shutter, submitLabel = "Save"): void {
    afterName = then;
    opener = openedBy;
    byId("name-title").textContent = title;
    find(form, 'button[type="submit"]').textContent = submitLabel;
    if (!input.value) input.value = readStored(() => localStorage, NAME_KEY) ?? "";
    error.hidden = true;
    sheet.showModal();
  }

  byId("name-close").addEventListener("click", () => sheet.close());
  document.addEventListener("guestbook-need-name", (e) => {
    if (!(e instanceof CustomEvent)) return;
    const then: () => void = e.detail;
    if (hasName()) then();
    else ask("Who’s writing?", then);
  });
  // Cancelled when there is no name yet, so the photos wait for "guest-named".
  document.addEventListener("photos-need-name", (e) => {
    if (hasName()) return;
    e.preventDefault();
    if (!sheet.open) ask("Your photos are waiting. What’s your name?", null, shutter, "Upload");
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = input.value.trim();
    const problem = !name ? NO_NAME : name.length > config.nameMax ? `Your name must be ${config.nameMax} characters or fewer.` : "";
    error.hidden = !problem;
    error.textContent = problem;
    if (problem) return;
    takeName(name);
    sheet.close();
    const next = afterName;
    afterName = null;
    next?.();
    document.dispatchEvent(new Event("guest-named"));
  });

  // Safari forgets a name the page saved after 7 days, and keeps one the server sent for a year. If this fails, the guest's next visit does the same.
  function keepForAYear(name: string): void {
    keeping = new AbortController();
    fetch(`/e/${config.token}/name`, { method: "POST", body: new URLSearchParams({ name }), redirect: "manual", signal: keeping.signal }).catch(() => {});
  }

  function takeName(name: string): void {
    // An answer still on its way would put the earlier name back.
    keeping?.abort();
    document.cookie = `${config.guestCookie}=${encodeURIComponent(name)}; Path=/; Max-Age=${config.guestCookieTtlS}; Secure; SameSite=Lax`;
    keepForAYear(name);
    writeStored(() => localStorage, NAME_KEY, name);
    onNamed(name);
    byId("me-initial").textContent = (new Intl.Segmenter().segment(name)[Symbol.iterator]().next().value?.segment ?? "").toUpperCase();
    byId("me-name").textContent = name;
  }

  // Saved without a reload, so the guest keeps their place and their uploads carry on.
  meSheet.addEventListener("submit", (e) => {
    const form = e.target;
    // The sample event takes the name its own way.
    if (e.defaultPrevented || !(form instanceof HTMLFormElement)) return;
    const field = form.elements.namedItem("name");
    if (!(field instanceof HTMLInputElement)) return;
    e.preventDefault();
    const name = field.value.trim();
    field.setCustomValidity(name ? "" : NO_NAME);
    field.addEventListener("input", () => field.setCustomValidity(""), { once: true });
    if (!field.reportValidity()) return;
    takeName(name);
    meSheet.close();
    showToast("Name saved");
    document.dispatchEvent(new Event("guest-named"));
  });

  return { sheet, ask, opener: () => opener };
}
