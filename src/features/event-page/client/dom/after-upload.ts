import { whileBusy } from "../../../../client/dom/busy";

type FirstUploadHost = {
  TOKEN: string;
  gridFigures(): HTMLElement[];
  unloaded(): number;
};

const FIRST_UPLOAD_MS = 3000;

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function setUpDigest(TOKEN: string): () => void {
  let digestDone = false;
  const digestForm = byId("digest");
  digestForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const note = byId("digest-status");
    const email = byId<HTMLInputElement>("digest-email").value;
    const button = digestForm.querySelector("button")!;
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

export function setUpHomeScreenOffer(TOKEN: string): () => void {
  const installKey = "install-offered-" + TOKEN;
  function offerHomeScreen(): void {
    const installSheet = document.getElementById("install-sheet") as HTMLDialogElement | null;
    if (!installSheet || installSheet.open) return;
    const isIPhone = /iPhone/.test(navigator.userAgent);
    const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(navigator.userAgent);
    const isStandalone = (navigator as { standalone?: boolean }).standalone === true;
    if (!isIPhone || isOtherBrowser || isStandalone) return;
    if (localStorage.getItem(installKey)) return;
    localStorage.setItem(installKey, "1");
    installSheet.showModal();
  }
  document.getElementById("install-close")?.addEventListener("click", () => document.querySelector<HTMLDialogElement>("#install-sheet")!.close());
  return offerHomeScreen;
}

export function setUpFirstUploadCelebration({ TOKEN, gridFigures, unloaded }: FirstUploadHost): () => void {
  const firstUploadKey = "first-upload-seen-" + TOKEN;
  let firstUploadTimer = 0;
  function celebrateFirstUpload(): void {
    if (localStorage.getItem(firstUploadKey)) return;
    localStorage.setItem(firstUploadKey, "1");
    const ready = gridFigures().filter((f) => !f.classList.contains("uploading"));
    const mineCount = ready.filter((f) => (f as HTMLElement).dataset.mine === "1").length;
    const total = ready.length + unloaded();
    const hint = byId("shutter-hint");
    hint.textContent = `You're in the album. ${mineCount} of ${total} ${total === 1 ? "photo" : "photos"}.`;
    hint.classList.add("shown");
    clearTimeout(firstUploadTimer);
    firstUploadTimer = window.setTimeout(() => {
      hint.classList.remove("shown");
      hint.textContent = "";
    }, FIRST_UPLOAD_MS);
  }
  return celebrateFirstUpload;
}
