import { parseLink, parseLinks, parseSaved, sentPercent, startOutcome, type WriteLink } from "../_direct-upload";
import { bytesPerSecond, originalOutcome, type OriginalOutcome } from "../_send-photo";
import { photoDetails, type Photo, type Saved, type SendWatch } from "./photo-details";
import { errorFor, watchedRequest } from "./watched-request";

export type DirectResult = { kind: "saved"; saved: Saved } | { kind: "switched-off" } | { kind: "failed" };
export type DirectOriginalResult = { kind: "answered"; outcome: OriginalOutcome } | { kind: "switched-off" } | { kind: "failed" };

export function usesDirectStorage(): boolean {
  return document.getElementById("pick")?.dataset.direct === "1";
}

// Throws when the server turned the photo down, which sending it another way wouldn't change.
// With `originalHash`, the server may hand out no link for the original, which then goes later on its own.
export async function sendDirect(token: string, photo: Photo, { activity, progress, measured }: SendWatch, originalHash: string | null): Promise<DirectResult> {
  if (!usesDirectStorage()) return { kind: "switched-off" };
  const { original, thumb, display } = photo.prepared;
  const details = photoDetails(photo);
  details.append("type", original.type);
  details.append("original_bytes", String(original.size));
  details.append("thumb_bytes", String(thumb.size));
  details.append("display_bytes", String(display.size));
  if (originalHash !== null) details.append("original_hash", originalHash);
  const start = await watchedRequest({ method: "POST", url: `/e/${token}/photos/direct`, body: details, onSent: activity });
  const outcome = startOutcome(start.status, start.text);
  if (outcome.kind === "switched-off") return outcome;
  if (outcome.kind !== "ready") throw errorFor(outcome);
  const links = parseLinks(start.text);

  const smallCopies: [WriteLink, Blob][] = [[links.thumb, thumb], [links.display, display]];
  const files: [WriteLink, Blob][] = links.original ? [[links.original, original], ...smallCopies] : smallCopies;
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
        if (put.status !== 200) throw new Error(`storage answered ${put.status}`);
      }),
    );
    measured(bytesPerSecond(totalBytes, Date.now() - startedAt));
    const finish = await watchedRequest({ method: "POST", url: `/e/${token}/photos/direct/${links.id}`, onSent: activity });
    activity();
    if (finish.status !== 201) throw new Error(`finishing answered ${finish.status}`);
    return { kind: "saved", saved: parseSaved(finish.text) };
  } catch (error) {
    stop.abort();
    console.warn("Sending straight to storage failed, so photos now go through the server.", error);
    return { kind: "failed" };
  }
}

// The original of a photo already in the event. "switched-off" sends it through the Worker instead: the server
// answers 404 for a link both when direct storage is off and when the photo is gone, and the Worker route tells them apart.
export async function sendOriginalDirect(token: string, photoId: string, original: Blob, { activity, measured }: SendWatch): Promise<DirectOriginalResult> {
  if (!usesDirectStorage()) return { kind: "switched-off" };
  const base = `/e/${token}/photos/${photoId}`;
  const size = new FormData();
  size.append("bytes", String(original.size));
  const linked = await watchedRequest({ method: "POST", url: `${base}/original-link`, body: size, onSent: activity });
  if (linked.status === 404) return { kind: "switched-off" };
  if (linked.status !== 200) return { kind: "answered", outcome: originalOutcome(linked.status, linked.text) };
  const startedAt = Date.now();
  try {
    const link = parseLink(JSON.parse(linked.text));
    const put = await watchedRequest({ method: "PUT", url: link.url, headers: link.headers, body: original, onSent: activity });
    const isStored = put.status === 200 || put.status === 412;
    if (!isStored) throw new Error(`storage answered ${put.status}`);
  } catch (error) {
    console.warn("Sending a full-size copy straight to storage failed, so photos now go through the server.", error);
    return { kind: "failed" };
  }
  measured(bytesPerSecond(original.size, Date.now() - startedAt));
  const arrived = await watchedRequest({ method: "POST", url: `${base}/original-arrived`, onSent: activity });
  activity();
  return { kind: "answered", outcome: originalOutcome(arrived.status, arrived.text) };
}
