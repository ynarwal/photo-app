import { readPhotoDetails } from "../_exif";
import { isHeic, type Prepared } from "../_prepare";
import type { Phase } from "../_upload-queue";
import type { SendWatch } from "./photo-details";
import { connectionDropped, findKnown, permanent, sendOriginal, sendPhoto, sha256Hex, type Saved } from "./send-photo";

export type Queued = {
  file: File;
  album: string;
  sharesLocation: boolean;
  phase: Phase;
  photoId: string | null;
  prepared: Prepared | null;
  prepareFailure: "unreadable" | "no converter" | null;
};
export type Sent = { kind: "saved"; saved: Saved } | { kind: "complete" } | { kind: "gone" };

// Sends what a queued photo has left: the photo, whole or as small copies when `splits`, or else its original.
// Throws an UploadError when it didn't go.
export async function sendQueued(token: string, item: Queued, { maxBytes, splits }: { maxBytes: number; splits: boolean }, watch: SendWatch): Promise<Sent> {
  const { file, prepared } = item;
  if (item.phase === "original") {
    if (!prepared || item.photoId === null) throw connectionDropped();
    return { kind: await sendOriginal(token, item.photoId, prepared.original, watch) };
  }
  const cantOpen = "This browser can’t open " + file.name + ". Try again from your phone’s camera roll.";
  const isOtherFile = file.type !== "" && !file.type.startsWith("image/");
  if (isOtherFile) throw permanent(file.name + " isn’t a photo, so it can’t be shared.", true);
  if (file.type === "" && !isHeic(file)) throw permanent(cantOpen, true);
  if (file.size > maxBytes) throw permanent(file.name + " is over 25 MB, which is too big to share.", true);
  if (!prepared) throw item.prepareFailure === "no converter" ? connectionDropped() : permanent(cantOpen, true);
  const hash = await sha256Hex(prepared.original).catch(() => null);
  const known = hash === null ? null : await findKnown(token, hash, item.album);
  if (known) return { kind: "saved", saved: known };
  const photo = { prepared, album: item.album, details: await readPhotoDetails(file, item.sharesLocation), laterHash: splits ? hash : null };
  return { kind: "saved", saved: await sendPhoto(token, photo, watch) };
}
