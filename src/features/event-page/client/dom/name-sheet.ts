import { byId, find } from "../../../../client/dom/find";
import { readStored, writeStored } from "../../../../client/_stored";

type NameSheetParts = {
  config: { nameMax: number; guestCookie: string; guestCookieTtlS: number };
  shutter: HTMLElement;
  hasName(): boolean;
  onNamed(name: string): void;
};

// The last name used is kept on this device only, to pre-fill the next event.
const NAME_KEY = "guest-name";

// Asks for the guest's name, for whichever part of the page needs it. Everyone hears "guest-named" once it is given.
export function setUpNameSheet({ config, shutter, hasName, onNamed }: NameSheetParts) {
  const sheet = byId("name-sheet", HTMLDialogElement);
  const form = byId("name-form", HTMLFormElement);
  const input = byId("name-input", HTMLInputElement);
  const error = byId("name-error");
  let afterName: (() => void) | null = null;
  let opener = shutter;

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
    const problem = !name ? "Please enter your name." : name.length > config.nameMax ? `Your name must be ${config.nameMax} characters or fewer.` : "";
    error.hidden = !problem;
    error.textContent = problem;
    if (problem) return;
    document.cookie = `${config.guestCookie}=${encodeURIComponent(name)}; Path=/; Max-Age=${config.guestCookieTtlS}; Secure; SameSite=Lax`;
    writeStored(() => localStorage, NAME_KEY, name);
    onNamed(name);
    byId("me-initial").textContent = (new Intl.Segmenter().segment(name)[Symbol.iterator]().next().value?.segment ?? "").toUpperCase();
    byId("me-name").textContent = name;
    sheet.close();
    const next = afterName;
    afterName = null;
    next?.();
    document.dispatchEvent(new Event("guest-named"));
  });

  return { sheet, ask, opener: () => opener };
}
