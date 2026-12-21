import type { SampleKind } from "./sample-kinds";

// What the landing page knows about one kind of event. `src` is a photo's address without its size: add "/thumb" or "/display".
// `words` fill the elements marked data-say, and `wide` says which photos suit a wide screen.
export type LandingSample = {
  kind: SampleKind;
  name: string;
  date: string;
  gap: string;
  lead: string;
  photos: { src: string; guest: string }[];
  wide: number[];
  words: Record<string, string>;
  demo: string;
  qr: string;
};
export type LandingSamples = Record<SampleKind, LandingSample>;

export const KIND_PATHS: Record<SampleKind, string> = {
  wedding: "/weddings",
  birthday: "/birthdays",
  race: "/races",
  conference: "/conferences",
  trip: "/trips",
  work: "/work-events",
  street: "/street-parties",
};

const TO_SEND_COUNT = 3;

// The newest photos are the visitor's to send. The rest are already in the event.
export function dealPhotos<Photo>(photos: Photo[]): { toSend: Photo[]; shown: Photo[] } {
  return { toSend: photos.slice(0, TO_SEND_COUNT), shown: photos.slice(TO_SEND_COUNT) };
}

// The last photo to send is already on the screen, so every other one changes something.
export function dealToScreen({ photos, wide }: Pick<LandingSample, "photos" | "wide">): { toSend: string[]; photoCount: number; sender: string } {
  const toSend = wide.flatMap((index) => photos[index]?.src ?? []);
  return { toSend, photoCount: photos.length - toSend.length + 1, sender: photos[0]?.guest ?? "" };
}

// The ordinary photo in the demo of the AI check: one that fills the venue's screen.
export function photoToCheck({ photos, wide }: Pick<LandingSample, "photos" | "wide">): { src: string; guest: string } {
  const photo = photos[wide[0] ?? 0];
  if (!photo) throw new Error("The landing sample has no photos");
  return photo;
}

// `spot` is a place in the sample and a size, such as "3/thumb". Kinds with fewer photos start again from the first.
export function photoAt({ photos }: Pick<LandingSample, "photos">, spot: string): string {
  const [place, size] = spot.split("/");
  return `${photos[Number(place) % photos.length]?.src}/${size}`;
}

export function isInSample({ photos }: Pick<LandingSample, "photos">, place: number): boolean {
  return place < photos.length;
}
