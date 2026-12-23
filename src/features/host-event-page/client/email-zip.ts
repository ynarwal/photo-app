import { refocusAfterBusy, whileBusy } from "../../../client/dom/busy";
import { byId, find } from "../../../client/dom/find";
import { hideToast, showError, showToast } from "../../../client/dom/toast";
import { readSendAnswer, SENT, type Answer, type SendResult } from "./_email-zip";
import { giveUpAfter } from "./dom/send-form";

const SEND_TIMEOUT_MS = 30_000;

const sheet = byId("download-sheet", HTMLDialogElement);
const form = byId("email-zip", HTMLFormElement);
const sendButton = find(form, "button", HTMLButtonElement);
const status = byId("email-zip-status");
let failure = "";

async function send(): Promise<Answer | null> {
  try {
    const res = await fetch(form.action, { method: "POST", signal: giveUpAfter(SEND_TIMEOUT_MS) });
    return { path: new URL(res.url).pathname, status: res.status, contentType: res.headers.get("content-type") ?? "", body: await res.text() };
  } catch {
    return null;
  }
}

function showInPanel({ isSent, message }: SendResult): void {
  status.classList.toggle("error", !isSent);
  status.textContent = message;
  status.scrollIntoView({ block: "nearest" });
}

function clearPanel(): void {
  status.classList.remove("error");
  status.textContent = "";
}

async function emailLink(): Promise<void> {
  clearPanel();
  hideToast(failure);
  const result = readSendAnswer(await whileBusy(sendButton, send));
  if (sheet.open) {
    showInPanel(result);
    return refocusAfterBusy(sendButton);
  }
  if (result.isSent) return showToast(SENT);
  failure = result.message;
  showError(failure);
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  void emailLink();
});
sheet.addEventListener("close", clearPanel);
