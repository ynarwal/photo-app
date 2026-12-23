import { find } from "../../../../client/dom/find";
import { fromServer } from "../../../../client/dom/server-html";
import { hideToast, showError } from "../../../../client/dom/toast";
import type { ZipEntry } from "../../../../core/zip-format";
import type { OwnPhoto } from "../_sample-event";
import { sampleFileName, zipAsk, zipBlob, type ZipAsk } from "../_sample-zip";

const CANT_START = "Couldn’t start the download. Try again.";
const ADDRESS_LASTS_MS = 60_000;

type Host = {
  token: string;
  photo(id: string): OwnPhoto | undefined;
  // Every photo in the sample, the visitor's included, as the server's tiles.
  everyTile(): Promise<string>;
};

function saveFile(file: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), ADDRESS_LASTS_MS);
}

export function setUpSampleDownloads({ token, photo, everyTile }: Host): void {
  async function fileOf(button: HTMLElement): Promise<ZipEntry> {
    const { id = "", name = "" } = button.dataset;
    const own = photo(id);
    if (own) return { name: own.saveName, time: own.addedAt, open: async () => own.original.stream() };
    const response = await fetch(`/e/${token}/photos/${id}/original`);
    if (!response.ok) throw new Error(`A sample photo answered ${response.status}`);
    const file = await response.blob();
    return { name: sampleFileName(name, id, file.type), time: Date.now(), open: async () => file.stream() };
  }

  async function saveZip({ ids }: ZipAsk): Promise<void> {
    const grid = find(fromServer(await everyTile()), "#grid");
    const buttons = [...grid.querySelectorAll<HTMLElement>("button.open")];
    const wanted = buttons.filter((button) => ids === null || ids.includes(button.dataset.id ?? ""));
    saveFile(await zipBlob(await Promise.all(wanted.map(fileOf))), "sample-event.zip");
  }

  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const ask = link && zipAsk(new URL(link.href), token);
    if (!ask || event.defaultPrevented) return;
    event.preventDefault();
    saveZip(ask).then(() => hideToast(CANT_START), () => showError(CANT_START));
  });

  // When a phone won't share a photo, the guest page opens the photo's address on the server, which has no photo of the visitor's.
  if (typeof navigator.share !== "function") return;
  const share = navigator.share.bind(navigator);
  const shareOrSave = async (data?: ShareData): Promise<void> => {
    try {
      await share(data);
    } catch (error) {
      const isClosedByVisitor = error instanceof Error && error.name === "AbortError";
      const files = data?.files ?? [];
      if (isClosedByVisitor || files.length !== 1 || !files[0]) throw error;
      saveFile(files[0], files[0].name);
    }
  };
  Object.defineProperty(navigator, "share", { value: shareOrSave, configurable: true });
}
