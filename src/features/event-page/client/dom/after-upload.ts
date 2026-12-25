import { byId, closest, find } from "../../../../client/dom/find";
import { whileBusy } from "../../../../client/dom/busy";
import { showNotice, showToast } from "../../../../client/dom/toast";
import { digestProblem, firstUploadHint, shouldOfferHomeScreen } from "../_after-upload";
import { readStored, writeStored } from "../../../../client/_stored";

type FirstUploadHost = {
  TOKEN: string;
  gridFigures(): HTMLElement[];
  unloaded(): number;
};

export function setUpDigest(TOKEN: string, thank: (message: string) => void): () => void {
  let digestDone = false;
  const digestForm = document.getElementById("digest");
  if (!digestForm) return () => {};
  const sheet = byId("digest-sheet", HTMLDialogElement);
  const opener = byId("digest-open");
  opener.addEventListener("click", () => sheet.showModal());
  digestForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const note = byId("digest-status");
    const email = byId("digest-email", HTMLInputElement).value;
    const button = find(digestForm, "button", HTMLButtonElement);
    note.textContent = "";
    const res = await whileBusy(button, () => fetch(`/e/${TOKEN}/digest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null));
    const problem = digestProblem(res?.status ?? null);
    if (problem !== null) {
      note.textContent = problem;
      return;
    }
    digestDone = true;
    opener.hidden = true;
    sheet.close();
    thank("Thanks! We’ll email you at most once a day.");
  });
  function offerDigest(): void {
    if (!digestDone) opener.hidden = false;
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
  function celebrateFirstUpload(): void {
    if (readStored(() => localStorage, firstUploadKey)) return;
    writeStored(() => localStorage, firstUploadKey, "1");
    const ready = gridFigures().filter((f) => !f.classList.contains("uploading"));
    const mine = ready.filter((f) => f.dataset.mine === "1");
    const waitingForHost = mine.some((f) => f.dataset.pending === "1");
    const total = ready.length + unloaded();
    const hint = firstUploadHint({ mineCount: mine.length, total, waitingForHost });
    if (waitingForHost) showNotice(hint);
    else showToast(hint);
  }
  return celebrateFirstUpload;
}
