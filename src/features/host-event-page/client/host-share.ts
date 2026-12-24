import { copyText } from "../../../client/dom/copy-text";
import { byId, find } from "../../../client/dom/find";
import { openSheet } from "../../../client/dom/sheets";
import { TOAST_MS } from "../../../client/_toast";
import { hideToast, showError, showToast } from "../../../client/dom/toast";
import { setUpLinkToggle } from "./dom/link-toggle";
import { setUpQrPng } from "./dom/qr-png";

const qrSheet = byId("qr-sheet", HTMLDialogElement);
find(document, ".print").addEventListener("click", () => print());
setUpQrPng();
byId("show-qr").addEventListener("click", () => openSheet(qrSheet));
setUpLinkToggle();
const copy = find(document, ".copy");
copy.addEventListener("click", async () => {
  if (await copyText(copy.dataset.link ?? "")) showToast("Copied");
  else showError("Couldn’t copy the link.");
});

if (navigator.share) {
  const button = find(document, ".share");
  button.hidden = false;
  button.addEventListener("click", () => {
    const { link, name } = button.dataset;
    if (link === undefined || name === undefined) return;
    navigator.share({ title: name, text: name, url: link }).catch(() => {});
  });
}

const CANT_COPY_MESSAGE = "Couldn’t copy it. Press and hold the words to copy them.";
const messagesSheet = byId("messages-sheet", HTMLDialogElement);
byId("messages").addEventListener("click", () => openSheet(messagesSheet));
const messageText = (button: HTMLElement) => byId(button.dataset.for ?? "").textContent ?? "";
for (const button of messagesSheet.querySelectorAll<HTMLElement>(".msg-copy")) {
  const label = button.firstChild;
  if (!label) continue;
  button.addEventListener("click", async () => {
    if (!(await copyText(messageText(button)))) return showError(CANT_COPY_MESSAGE);
    hideToast(CANT_COPY_MESSAGE);
    label.textContent = "Copied";
    setTimeout(() => { label.textContent = "Copy"; }, TOAST_MS);
  });
}
if (navigator.share) {
  for (const button of messagesSheet.querySelectorAll<HTMLElement>(".msg-share")) {
    button.hidden = false;
    button.addEventListener("click", () => {
      navigator.share({ text: messageText(button) }).catch(() => {});
    });
  }
}
