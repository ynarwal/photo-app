// A "beforeclose" listener can call preventDefault() to keep the sheet open.
export function mayClose(sheet: HTMLDialogElement): boolean {
  return sheet.dispatchEvent(new Event("beforeclose", { bubbles: true, cancelable: true }));
}
