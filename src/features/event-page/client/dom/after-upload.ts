import { byId, closest, find } from "../../../../client/dom/find";
import { whileBusy } from "../../../../client/dom/busy";
import { firstUploadHint, shouldOfferHomeScreen } from "../_after-upload";
import { readStored, writeStored } from "../../../../client/_stored";

type FirstUploadHost = {
  TOKEN: string;
  gridFigures(): HTMLElement[];
  unloaded(): number;
};

const FIRST_UPLOAD_MS = 3000;

export function setUpDigest(TOKEN: string): () => void {
  let digestDone = false;
  const digestForm = byId("digest");
  digestForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const note = byId("digest-status");
    const email = byId("digest-email", HTMLInputElement).value;
    const button = find(digestForm, "button", HTMLButtonElement);
    const res = await whileBusy(button, () => fetch(`/e/${TOKEN}/digest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }));
    if (!res.ok) {
      note.textContent = "Please check the email address and try again.";
      return;
    }
    digestDone = true;
    digestForm.innerHTML = "<p role='status'>Thanks! We’ll email you at most once a day.</p>";
  });
  function offerDigest(): void {
    if (!digestDone) byId("digest").hidden = false;
  }
  return offerDigest;
}

export function setUpHomeScreenOffer(TOKEN: string): (stillSending: number) => void {
  const installKey = "install-offered-" + TOKEN;
  function offerHomeScreen(stillSending: number): void {
    const installSheet = document.getElementById("install-sheet") as HTMLDialogElement | null;
    if (!installSheet || installSheet.open) return;
    const isStandalone = (navigator as { standalone?: boolean }).standalone === true;
    const shouldOffer = shouldOfferHomeScreen({ userAgent: navigator.userAgent, isStandalone, alreadyOffered: Boolean(readStored(() => localStorage, installKey)), stillSending });
    if (!shouldOffer) return;
    writeStored(() => localStorage, installKey, "1");
    installSheet.showModal();
  }
  const installClose = document.getElementById("install-close");
  installClose?.addEventListener("click", () => closest(installClose, "dialog", HTMLDialogElement).close());
  return offerHomeScreen;
}

export function setUpFirstUploadCelebration({ TOKEN, gridFigures, unloaded }: FirstUploadHost): () => void {
  const firstUploadKey = "first-upload-seen-" + TOKEN;
  let firstUploadTimer = 0;
  function celebrateFirstUpload(): void {
    if (readStored(() => localStorage, firstUploadKey)) return;
    writeStored(() => localStorage, firstUploadKey, "1");
    const ready = gridFigures().filter((f) => !f.classList.contains("uploading"));
    const mine = ready.filter((f) => f.dataset.mine === "1");
    const waitingForHost = mine.some((f) => f.dataset.pending === "1");
    const total = ready.length + unloaded();
    const hint = byId("shutter-hint");
    hint.textContent = firstUploadHint({ mineCount: mine.length, total, waitingForHost });
    hint.classList.add("shown");
    clearTimeout(firstUploadTimer);
    firstUploadTimer = window.setTimeout(() => {
      hint.classList.remove("shown");
      hint.textContent = "";
    }, FIRST_UPLOAD_MS);
  }
  return celebrateFirstUpload;
}
