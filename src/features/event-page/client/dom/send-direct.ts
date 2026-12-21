import { parseLinks, parseOriginalLink, parseSaved, sentPercent, startOutcome, type WriteLink } from "../_direct-upload";
import { bytesPerSecond, originalOutcome } from "../_send-photo";
import { photoDetails, type Photo, type Saved, type SendWatch } from "./photo-details";
import { errorFor, watchedRequest } from "./watched-request";

export type DirectResult = { kind: "saved"; saved: Saved } | { kind: "switched-off" } | { kind: "failed" };
export type DirectOriginalResult = { kind: "complete" } | { kind: "gone" } | { kind: "switched-off" } | { kind: "failed" };

export function usesDirectStorage(): boolean {
  return document.getElementById("pick")?.dataset.direct === "1";
}

// Throws when the server turned the photo down, which sending it another way wouldn't change.
// The server's links decide what goes: all three files, or only the small copies when the original follows later.
export async function sendDirect(token: string, photo: Photo, watch: SendWatch): Promise<DirectResult> {
  if (!usesDirectStorage()) return { kind: "switched-off" };
  const { original, thumb, display } = photo.prepared;
  const details = photoDetails(photo);
  details.append("type", original.type);
  details.append("original_bytes", String(original.size));
  details.append("thumb_bytes", String(thumb.size));
  details.append("display_bytes", String(display.size));
  if (photo.laterHash) details.append("original_hash", photo.laterHash);
  const start = await watchedRequest({ method: "POST", url: `/e/${token}/photos/direct`, body: details, onSent: watch.activity });
  const outcome = startOutcome(start.status, start.text);
  if (outcome.kind === "switched-off") return outcome;
  if (outcome.kind !== "ready") throw errorFor(outcome);
  const links = parseLinks(start.text);

  const files: [WriteLink, Blob][] = [[links.thumb, thumb], [links.display, display]];
  if (links.original) files.push([links.original, original]);
  try {
    await putAll(files, watch);
    const finish = await watchedRequest({ method: "POST", url: `/e/${token}/photos/direct/${links.id}`, onSent: watch.activity });
    watch.activity();
    if (finish.status !== 201) throw new Error(`finishing answered ${finish.status}`);
    return { kind: "saved", saved: parseSaved(finish.text) };
  } catch (error) {
    console.warn("Sending straight to storage failed, so photos now go through the server.", error);
    return { kind: "failed" };
  }
}

// The second step: a fresh link for the original, the PUT, then the server checks what arrived.
// A 404 for the link counts as "switched-off": the Worker route then says whether storage is off or the photo is gone.
export async function sendOriginalDirect(token: string, id: string, original: Blob, watch: SendWatch): Promise<DirectOriginalResult> {
  if (!usesDirectStorage()) return { kind: "switched-off" };
  const ask = new FormData();
  ask.append("bytes", String(original.size));
  const asked = await watchedRequest({ method: "POST", url: `/e/${token}/photos/${id}/original-link`, body: ask, onSent: watch.activity });
  const linkOutcome = originalOutcome(asked.status, asked.text);
  if (linkOutcome.kind === "gone") return { kind: "switched-off" };
  if (linkOutcome.kind !== "complete") throw errorFor(linkOutcome);
  const link = parseOriginalLink(asked.text);
  if (!link) return { kind: "complete" };
  try {
    // 412 means another uploader's copy is already there, which is just as good.
    await putAll([[link, original]], watch, [200, 412]);
  } catch (error) {
    console.warn("Sending straight to storage failed, so photos now go through the server.", error);
    return { kind: "failed" };
  }
  const arrived = await watchedRequest({ method: "POST", url: `/e/${token}/photos/${id}/original-arrived`, onSent: watch.activity });
  watch.activity();
  const outcome = originalOutcome(arrived.status, arrived.text);
  if (outcome.kind === "complete" || outcome.kind === "gone") return outcome;
  throw errorFor(outcome);
}

async function putAll(files: [WriteLink, Blob][], { activity, progress, measured }: SendWatch, okStatuses = [200]): Promise<void> {
  const totalBytes = files.reduce((sum, [, file]) => sum + file.size, 0);
  const sent = files.map(() => 0);
  const startedAt = Date.now();
  const stop = new AbortController();
  const clock = { lastMoveAt: startedAt };
  try {
    await Promise.all(
      files.map(async ([link, file], i) => {
        const onSent = (bytes: number) => {
          sent[i] = bytes;
          activity();
          progress(sentPercent(sent, totalBytes));
        };
        const put = await watchedRequest({ method: "PUT", url: link.url, headers: link.headers, body: file, onSent, signal: stop.signal, clock });
        if (!okStatuses.includes(put.status)) throw new Error(`storage answered ${put.status}`);
      }),
    );
  } catch (error) {
    stop.abort();
    throw error;
  }
  measured(bytesPerSecond(totalBytes, Date.now() - startedAt));
}
