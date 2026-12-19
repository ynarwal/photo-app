import type { Prepared } from "../_prepare";

// `album` is where the photo ended up: a photo already in another album stays there.
export type Saved = { id: string; pending: boolean; saveName: string; album?: string };
export type Photo = { prepared: Prepared; album: string; takenAt: number | null };

export type SendWatch = {
  activity(): void;
  progress(pct: number): void;
  measured(bytesPerSecond: number): void;
};

export function photoDetails({ prepared, album, takenAt }: Photo): FormData {
  const details = new FormData();
  details.append("album", album);
  details.append("width", String(prepared.width));
  details.append("height", String(prepared.height));
  if (takenAt !== null) details.append("taken_at", String(takenAt));
  return details;
}
