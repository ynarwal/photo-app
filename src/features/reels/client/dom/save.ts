import { byId } from "../../../../client/dom/find";
import { saveWay, type SaveWay } from "../_save-way";
import type { Reel } from "../_reel-list";

type SaveHost = { originalUrl(id: string): string; zipUrl(id: string): string; current(): Reel | null };

function canShareVideos(): boolean {
  return "canShare" in navigator && navigator.canShare({ files: [new File([""], "a.mp4", { type: "video/mp4" })] });
}

export function setUpSave({ originalUrl, zipUrl, current }: SaveHost): { hrefFor(reel: Reel): string } {
  const canShareFiles = canShareVideos();
  const hasTouch = matchMedia("(pointer: coarse)").matches;
  const isIphoneApp = "standalone" in navigator && navigator.standalone === true;
  const link = byId("reels-save", HTMLAnchorElement);
  let started: { id: string; response: Promise<Response> } | null = null;
  let isSaving = false;

  const wayFor = (reel: Reel): SaveWay => saveWay({ bytes: reel.bytes, canShareFiles, hasTouch, isIphoneApp });

  function startFetch(id: string): Promise<Response> {
    if (started?.id === id) return started.response;
    const response = fetch(originalUrl(id));
    response.catch(() => {});
    started = { id, response };
    return response;
  }

  async function share(reel: Reel): Promise<void> {
    const response = await startFetch(reel.id);
    if (!response.ok) throw new Error(`The video answered ${response.status}`);
    const blob = await response.blob();
    await navigator.share({ files: [new File([blob], reel.saveName, { type: blob.type })] });
  }

  link.addEventListener("pointerdown", () => {
    const reel = current();
    if (reel && !isSaving && wayFor(reel) === "share") startFetch(reel.id);
  });
  link.addEventListener("click", async (event) => {
    const reel = current();
    if (!reel || wayFor(reel) !== "share") return;
    event.preventDefault();
    if (isSaving) return;
    isSaving = true;
    link.setAttribute("aria-busy", "true");
    try {
      await share(reel);
    } catch (error) {
      const isClosedByGuest = error instanceof DOMException && error.name === "AbortError";
      if (!isClosedByGuest) location.href = `${originalUrl(reel.id)}?download=1`;
    } finally {
      started = null;
      isSaving = false;
      link.removeAttribute("aria-busy");
    }
  });

  return { hrefFor: (reel) => (wayFor(reel) === "zip" ? zipUrl(reel.id) : `${originalUrl(reel.id)}?download=1`) };
}
