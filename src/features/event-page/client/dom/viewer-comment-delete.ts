import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { find } from "../../../../client/dom/find";

type Asked = { url: string; onDeleted(): void };

const CANT_DELETE = "Couldn’t delete the comment.";

// Nothing is deleted until the host confirms in the sheet.
export function setUpCommentDelete(host: Window["viewerHost"]): (opener: HTMLElement, asked: Asked) => void {
  const sheet = document.getElementById("comment-delete-sheet");
  if (!(sheet instanceof HTMLDialogElement)) return () => {};
  const confirm = find(sheet, "#comment-delete-confirm", HTMLButtonElement);
  let current: Asked | null = null;

  confirm.addEventListener("click", async () => {
    const asked = current;
    if (!asked) return;
    const res = await whileBusy(confirm, () => fetch(asked.url, { method: "POST" }).catch(() => null));
    if (!res?.ok) {
      refocusAfterBusy(confirm);
      host.showError(CANT_DELETE);
      return;
    }
    host.hideToast(CANT_DELETE);
    if (current === asked) sheet.close();
    asked.onDeleted();
  });

  return (opener, asked) => {
    current = asked;
    // Safari doesn't focus a tapped button, and closing a sheet returns focus to what had it.
    opener.focus();
    sheet.showModal();
  };
}
