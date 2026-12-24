import { copyText } from "../../../../client/dom/copy-text";
import { closest, find } from "../../../../client/dom/find";
import { showError, showToast } from "../../../../client/dom/toast";

export function setUpHostShare(): void {
  const shareLink = document.getElementById("host-share-link");
  if (!shareLink) return;
  shareLink.addEventListener("click", async () => {
    const { link, name } = shareLink.dataset;
    if (link === undefined || name === undefined) return;
    const canShare = typeof navigator.share === "function";
    if (canShare) return navigator.share({ title: name, text: name, url: link }).catch(() => {});
    if (await copyText(link)) showToast("Link copied");
    else showError("Couldn’t copy the link.");
  });
  find(closest(shareLink, "#host-share"), "#host-show-qr").addEventListener("click", () => document.querySelector<HTMLDialogElement>("#host-qr-sheet")?.showModal());
}
