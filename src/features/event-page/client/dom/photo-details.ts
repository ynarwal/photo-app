import type { PhotoDetails } from "../_exif";
import type { Prepared } from "../_prepare";
import type { SpeedMeter } from "../_upload-speed";

// `album` is where the photo ended up: a photo already in another album stays there.
export type Saved = { id: string; pending: boolean; saveName: string; album?: string };
export type Photo = { prepared: Prepared; album: string; details: PhotoDetails };

export type SendWatch = {
  activity(): void;
  progress(pct: number): void;
  // The photo's files are all in storage, and only the server's answer is left.
  filesSent(): void;
  meter: SpeedMeter;
  measured(bytesPerSecond: number): void;
};

export type Described = { prepared: Pick<Prepared, "width" | "height">; album: string; details: PhotoDetails };

export function photoDetails({ prepared, album, details }: Described): FormData {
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
