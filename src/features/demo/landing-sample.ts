import type { SampleKind } from "./sample-kinds";

// What the landing page knows about one kind of event. `src` is a photo's address without its size: add "/thumb" or "/display".
export type LandingSample = {
  kind: SampleKind;
  name: string;
  date: string;
  note: string;
  challenges: string[];
  photos: { src: string; guest: string }[];
  demo: string;
  qr: string;
};
export type LandingSamples = Record<SampleKind, LandingSample>;

const TO_SEND_COUNT = 3;

// The newest photos are the visitor's to send. The rest are already in the event.
export function dealPhotos<Photo>(photos: Photo[]): { toSend: Photo[]; shown: Photo[] } {
  return { toSend: photos.slice(0, TO_SEND_COUNT), shown: photos.slice(TO_SEND_COUNT) };
}
