import { byId } from "../../../../client/dom/find";
import { fetchOriginal } from "./fetch-original";

type SaveHost = { photoUrl(id: string): string; originalUrl(id: string): string; current(): HTMLElement | undefined };

export function setUpSave({ photoUrl, originalUrl, current }: SaveHost): { showSave(tile: HTMLElement): void } {
  const canShareFiles = "canShare" in navigator && "share" in navigator && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] });
  const downloadLink = byId("download", HTMLAnchorElement);
  let isSaving = false;
  let startedFetch: { id: string; response: Promise<Response> } | null = null;

  const servedOriginal = (id: string) => `${photoUrl(id)}/original`;

  // Safari drops the tap's permission for the share sheet if the original takes too long, so start early.
  function startFetch(id: string): Promise<Response> {
    if (startedFetch?.id === id) return startedFetch.response;
    const response = fetchOriginal(servedOriginal(id));
    response.catch(() => {});
    startedFetch = { id, response };
    return response;
  }

  async function share({ dataset }: HTMLElement, id: string): Promise<void> {
    const response = await startFetch(id);
    if (!response.ok) throw new Error(`The original answered ${response.status}`);
    const blob = await response.blob();
    const fallbackName = `${id.slice(0, 8)}.${blob.type.split("/")[1] || "jpg"}`;
    await navigator.share({ files: [new File([blob], dataset.saveName || fallbackName, { type: blob.type })] });
  }

  downloadLink.addEventListener("pointerdown", () => {
    const id = current()?.dataset.id;
    if (canShareFiles && id && !isSaving) startFetch(id);
  });

  downloadLink.addEventListener("click", async (e) => {
    const tile = current();
    const id = tile?.dataset.id;
    if (!canShareFiles || !tile || !id) return;
    e.preventDefault();
    if (isSaving) return;
    isSaving = true;
    downloadLink.setAttribute("aria-busy", "true");
    downloadLink.classList.add("busy");
    try {
      await share(tile, id);
    } catch (error) {
      const isClosedByGuest = error instanceof Error && error.name === "AbortError";
      if (!isClosedByGuest) window.location.href = `${servedOriginal(id)}?download=1`;
    } finally {
      startedFetch = null;
      isSaving = false;
      downloadLink.removeAttribute("aria-busy");
      downloadLink.classList.remove("busy");
    }
  });

  return {
    showSave(tile: HTMLElement): void {
      downloadLink.href = originalUrl(tile.dataset.id ?? "");
      downloadLink.download = tile.dataset.saveName ?? "";
    },
  };
}
