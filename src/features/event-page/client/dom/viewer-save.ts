import { fetchOriginal, stillArriving } from "./fetch-original";
import { byId } from "../../../../client/dom/find";
import { showToast } from "../../../../client/dom/toast";

export function setUpSave(current: () => HTMLElement | undefined): void {
  const canShareFiles = "canShare" in navigator && "share" in navigator && navigator.canShare({ files: [new File([""], "a.jpg", { type: "image/jpeg" })] });
  const downloadLink = byId("download", HTMLAnchorElement);
  let isSavingPhoto = false;
  let startedFetch: { url: string; response: Promise<Response> } | null = null;

  // Safari drops the tap's permission for the share sheet if the original takes too long, so start early.
  function startFetch(url: string) {
    if (startedFetch?.url === url) return startedFetch.response;
    const response = fetchOriginal(url);
    response.catch(() => {});
    startedFetch = { url, response };
    return response;
  }

  downloadLink.addEventListener("pointerdown", () => {
    if (!canShareFiles || isSavingPhoto) return;
    startFetch(downloadLink.href);
  });

  downloadLink.addEventListener("click", async (e) => {
    if (!canShareFiles) return;
    e.preventDefault();
    if (isSavingPhoto) return;
    isSavingPhoto = true;
    downloadLink.setAttribute("aria-busy", "true");
    downloadLink.classList.add("busy");
    const url = downloadLink.href;
    try {
      const response = await startFetch(url);
      const arriving = await stillArriving(response);
      if (arriving !== null) {
        showToast(arriving);
        return;
      }
      if (!response.ok) throw new Error("fetch failed");
      const blob = await response.blob();
      const fallbackName = `${current()!.dataset.id!.slice(0, 8)}.${blob.type.split("/")[1] || "jpg"}`;
      const file = new File([blob], downloadLink.download || fallbackName, { type: blob.type });
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      window.location.href = `${url}?download=1`;
    } finally {
      startedFetch = null;
      isSavingPhoto = false;
      downloadLink.removeAttribute("aria-busy");
      downloadLink.classList.remove("busy");
    }
  });
}
