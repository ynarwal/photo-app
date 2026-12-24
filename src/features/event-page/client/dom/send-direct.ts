import { parseLinks, parseSaved, sentPercent, startOutcome, type WriteLink } from "../_direct-upload";
import { giveUp, tellGivenUp } from "./given-up";
import { photoDetails, type Photo, type Saved, type SendWatch } from "./photo-details";
import { errorFor, watchedRequest } from "./watched-request";

export type DirectResult = { kind: "saved"; saved: Saved } | { kind: "switched-off" } | { kind: "failed" };

export function usesDirectStorage(): boolean {
  return document.getElementById("pick")?.dataset.direct === "1";
}

// Throws when the server turned the photo down, which sending it another way wouldn't change.
export async function sendDirect(token: string, photo: Photo, { activity, progress, filesSent, meter, measured }: SendWatch): Promise<DirectResult> {
  if (!usesDirectStorage()) return { kind: "switched-off" };
  const { original, thumb, display } = photo.prepared;
  const details = photoDetails(photo);
  details.append("type", original.type);
  details.append("original_bytes", String(original.size));
  details.append("thumb_bytes", String(thumb.size));
  details.append("display_bytes", String(display.size));
  const wasTold = tellGivenUp(details);
  const start = await watchedRequest({ method: "POST", url: `/e/${token}/photos/direct`, body: details, onSent: activity });
  const outcome = startOutcome(start.status, start.text);
  if (outcome.kind === "switched-off") return outcome;
  if (outcome.kind !== "ready") throw errorFor(outcome);
  wasTold();
  const links = parseLinks(start.text);

  const files: [WriteLink, Blob][] = [[links.original, original], [links.thumb, thumb], [links.display, display]];
  const totalBytes = original.size + thumb.size + display.size;
  const sent = files.map(() => 0);
  const speedAt = meter.start(Date.now());
  const stop = new AbortController();
  const clock = { lastMoveAt: Date.now() };
  try {
    await Promise.all(
      files.map(async ([link, file], i) => {
        const onSent = (bytes: number) => {
          meter.add(bytes - (sent[i] ?? 0));
          sent[i] = bytes;
          activity();
          progress(sentPercent(sent, totalBytes));
        };
        const put = await watchedRequest({ method: "PUT", url: link.url, headers: link.headers, body: file, onSent, signal: stop.signal, clock });
        if (put.status !== 200) throw new Error(`storage answered ${put.status}`);
      }),
    );
    measured(speedAt(Date.now()));
    filesSent();
    const finish = await watchedRequest({ method: "POST", url: `/e/${token}/photos/direct/${links.id}`, onSent: activity });
    activity();
    if (finish.status !== 201) throw new Error(`finishing answered ${finish.status}`);
    return { kind: "saved", saved: parseSaved(finish.text) };
  } catch (error) {
    stop.abort();
    giveUp(links.id);
    console.warn("Sending straight to storage failed, so photos go through the server for a while.", error);
    return { kind: "failed" };
  }
}
