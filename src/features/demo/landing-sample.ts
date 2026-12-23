import type { CloseUp, SpotName, Spots } from "./landing-spots";
import type { SampleKind } from "./sample-kinds";

// What the landing page knows about one kind of event. `src` is a photo's address without its size: add "/thumb" or "/display".
// `words` fill the elements marked data-say, and `spots` say which photos go where on the page.
export type LandingSample = {
  kind: SampleKind;
  name: string;
  date: string;
  gap: string;
  lead: string;
  photos: { src: string; guest: string }[];
  spots: Spots;
  closeUp: CloseUp;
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

type Photo = LandingSample["photos"][number];

export function photosIn({ photos, spots }: Pick<LandingSample, "photos" | "spots">, name: SpotName): Photo[] {
  return spots[name].flatMap((index) => photos[index] ?? []);
}

// The first photo to send is already on the screen, so every other one changes something.
export function dealToScreen(sample: Pick<LandingSample, "photos" | "spots">): { toSend: Photo[]; photoCount: number } {
  const toSend = photosIn(sample, "screen");
  return { toSend, photoCount: sample.photos.length - toSend.length + 1 };
}

// The ordinary photo in the demo of the AI check: the newest one, which fills the venue's screen.
export function photoToCheck({ photos }: Pick<LandingSample, "photos">): Photo {
  const [photo] = photos;
  if (!photo) throw new Error("The landing sample has no photos");
  return photo;
}

// A place is a number in the kind's list, such as "3", or a numbered spot, such as "library.2".
function indexOf(spots: Spots, place: string): number | undefined {
  const [name = "", number] = place.split(".");
  if (number === undefined) return Number(name);
  return Object.entries(spots).find(([spot]) => spot === name)?.[1][Number(number)];
}

// `spot` is a place and a size, such as "3/thumb". Kinds with fewer photos start again from the first.
export function photoAt({ photos, spots }: Pick<LandingSample, "photos" | "spots">, spot: string): string {
  const [place = "", size] = spot.split("/");
  return `${photos[(indexOf(spots, place) ?? 0) % photos.length]?.src}/${size}`;
}

export function isInSample({ photos, spots }: Pick<LandingSample, "photos" | "spots">, place: string): boolean {
  const index = indexOf(spots, place);
  return index !== undefined && index < photos.length;
}
