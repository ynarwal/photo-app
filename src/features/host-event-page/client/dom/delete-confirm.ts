import { CONFIRM_NAME_FIELD, isNameTyped } from "../../../../core/host-pages";

const NAME_INPUT = `input[name="${CONFIRM_NAME_FIELD}"]`;

function showTyped(input: HTMLInputElement): void {
  const button = input.form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (button) button.disabled = !isNameTyped(input.value, input.dataset.eventName ?? "");
}

// The delete button waits for the event's name, and a closed sheet forgets what was typed.
export function askForEventName(root: ParentNode & EventTarget): void {
  root.addEventListener("input", (e) => {
    if (e.target instanceof HTMLInputElement && e.target.matches(NAME_INPUT)) showTyped(e.target);
  });
  root.addEventListener(
    "close",
    (e) => {
      const input = e.target instanceof HTMLDialogElement ? e.target.querySelector<HTMLInputElement>(NAME_INPUT) : null;
      if (!input) return;
      input.value = "";
      showTyped(input);
    },
    true,
  );
  for (const input of root.querySelectorAll<HTMLInputElement>(NAME_INPUT)) showTyped(input);
}
