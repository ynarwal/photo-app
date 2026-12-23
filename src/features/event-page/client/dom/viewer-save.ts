import { byId } from "../../../../client/dom/find";
import { saveWay, type SaveWay } from "../_save-way";
import { fetchOriginal } from "./fetch-original";

type SaveHost = { photoUrl(id: string): string; originalUrl(id: string): string; zipUrl(id: string): string; current(): HTMLElement | undefined };

function canShare(name: string, type: string): boolean {
  return "canShare" in navigator && "share" in navigator && navigator.canShare({ files: [new File([""], name, { type })] });
}

export function setUpSave({ photoUrl, originalUrl, zipUrl, current }: SaveHost): { showSave(tile: HTMLElement): void } {
  const canSharePhotos = canShare("a.jpg", "image/jpeg");
  const canShareVideos = canShare("a.mp4", "video/mp4");
  const hasTouch = matchMedia("(pointer: coarse)").matches;
  const isIphoneApp = "standalone" in navigator && navigator.standalone === true;
  const downloadLink = byId("download", HTMLAnchorElement);
  let isSaving = false;
  let startedFetch: { id: string; response: Promise<Response> } | null = null;

  const servedOriginal = (id: string) => `${photoUrl(id)}/original`;

  function wayFor({ dataset }: HTMLElement): SaveWay {
    if (dataset.clip === undefined) return canSharePhotos ? "share" : "link";
    return saveWay({ bytes: dataset.bytes === undefined ? null : Number(dataset.bytes), canShareFiles: canShareVideos, hasTouch, isIphoneApp });
  }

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
    const tile = current();
    if (tile?.dataset.id && !isSaving && wayFor(tile) === "share") startFetch(tile.dataset.id);
  });

  downloadLink.addEventListener("click", async (e) => {
    const tile = current();
    const id = tile?.dataset.id;
    if (!tile || !id || wayFor(tile) !== "share") return;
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
      const id = tile.dataset.id ?? "";
      const isClip = tile.dataset.clip !== undefined;
      const clipUrl = wayFor(tile) === "zip" ? zipUrl(id) : `${servedOriginal(id)}?download=1`;
      for (const link of [downloadLink, byId("video-failed-save", HTMLAnchorElement)]) {
        link.href = isClip ? clipUrl : originalUrl(id);
        link.download = tile.dataset.saveName ?? "";
      }
    },
  };
}
