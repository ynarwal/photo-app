// Disables the button and shows a spinner in place of its icon until the work ends.
export async function whileBusy<T>(button: HTMLButtonElement, work: () => Promise<T>): Promise<T> {
  const wasDisabled = button.disabled;
  button.style.minWidth = `${button.offsetWidth}px`;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  try {
    return await work();
  } finally {
    button.disabled = wasDisabled;
    button.removeAttribute("aria-busy");
    button.style.minWidth = "";
  }
}

export function refocusAfterBusy(control: HTMLElement | null): void {
  if (document.activeElement === document.body) control?.focus();
}
