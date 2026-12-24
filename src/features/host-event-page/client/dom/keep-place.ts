import { formKey } from "./drafts";

const keyOf = (form: HTMLFormElement) => form.dataset.item ?? formKey(form);

// A save redraws the rows and forms, so this finds what now stands where the given control was.
export function redrawn(control: HTMLElement): HTMLElement | null {
  if (control.isConnected) return control;
  if (control.dataset.sheet) return document.querySelector<HTMLElement>(`[data-sheet="${control.dataset.sheet}"]`);
  const form = control.closest("form");
  if (!form) return null;
  const drawnAgain = [...document.querySelectorAll("form")].find((candidate) => keyOf(candidate) === keyOf(form));
  // Once every suggestion is used their form is gone, and typing a challenge is what is left to do.
  if (!drawnAgain) return form.dataset.item === "suggestions" ? document.querySelector<HTMLElement>("dialog[open] .challenge-add input") : null;
  const controls = [...drawnAgain.elements];
  // A suggestion leaves the form once it is used, and after the last in the row there is nothing at its spot.
  const sameSpot = controls[[...form.elements].indexOf(control)] ?? controls.at(-1);
  return sameSpot instanceof HTMLElement ? sameSpot : null;
}
