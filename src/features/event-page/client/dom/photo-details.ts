import type { PhotoDetails } from "../_exif";
import type { Prepared } from "../_prepare";

// `album` is where the photo ended up: a photo already in another album stays there.
// `awaitingOriginal` means the server has the small copies and wants this phone to send the original too.
export type Saved = { id: string; pending: boolean; saveName: string; album?: string; awaitingOriginal?: boolean };
// With `laterHash`, the small copies go now and the original, whose SHA-256 that is, goes later.
export type Photo = { prepared: Prepared; album: string; details: PhotoDetails; laterHash: string | null };

export type SendWatch = {
  activity(): void;
  progress(pct: number): void;
  measured(bytesPerSecond: number): void;
};

export function photoDetails({ prepared, album, details }: Photo): FormData {
  const form = new FormData();
  form.append("album", album);
  form.append("width", String(prepared.width));
  form.append("height", String(prepared.height));
  if (details.takenAt !== null) form.append("taken_at", String(details.takenAt));
  if (details.location) {
    form.append("latitude", details.location.latitude.toFixed(6));
    form.append("longitude", details.location.longitude.toFixed(6));
  }
  return form;
}
