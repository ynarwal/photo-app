import { closest, find } from "../../../../client/dom/find";

function onSwitch(e: Event): void {
  const input = e.target;
  if (!(input instanceof HTMLInputElement) || input.getAttribute("role") !== "switch" || !input.form) return;
  const needsPassword = input.form.classList.contains("protect") && input.checked;
  if (!needsPassword) return input.form.requestSubmit();
  const pw = find(input.form, ".pw");
  const field = find(pw, "input", HTMLInputElement);
  pw.hidden = false;
  field.disabled = false;
  field.required = true;
  field.focus();
}

export function updateNoteCount(note: HTMLTextAreaElement): void {
  const count = find(closest(note, "form"), ".char-count");
  count.textContent = `${note.value.length} / ${count.dataset.max}`;
  count.classList.toggle("near-limit", note.value.length >= Number(count.dataset.near));
}

// How the forms in the settings' sheets behave before they are sent: a switch saves itself, and the note counts its letters.
export function setUpSettingForms(root: HTMLElement): void {
  root.addEventListener("change", onSwitch);
  root.addEventListener("input", (e) => {
    if (e.target instanceof HTMLTextAreaElement && e.target.matches(".welcome-form textarea")) updateNoteCount(e.target);
  });
}

// The colour sheet has one button per colour, and the form sends the one that was tapped.
export function fillPickedColour(form: HTMLFormElement, submitter: HTMLElement | null): void {
  const picked = submitter?.dataset.wrapper;
  if (picked !== undefined) find(form, 'input[name="wrapper"]', HTMLInputElement).value = picked;
}
