import type { SampleKind } from "./sample-kinds";

export type SpotName = "library" | "wall" | "screen" | "closeUp" | "present";
export type Spots = Record<SpotName, number[]>;
// `at` is what the magnifying glass opens on: how far across and down the photo it is, from 0 to 1.
export type CloseUp = { at: [number, number]; alt: string };

type LandingSpots = Spots & { detail: CloseUp };

// Each number is a photo's place in the kind's own list. The first photo of `screen` is up when the page opens.
export const LANDING_SPOTS: Record<SampleKind, LandingSpots> = {
  wedding: { library: [6, 12, 14, 5, 13, 7], wall: [0, 1, 3, 4, 8, 9, 2, 10, 11], screen: [8, 7, 6, 9, 0, 14], closeUp: [4], present: [0, 9, 5, 3, 10, 14, 6, 11, 2], detail: { at: [0.39, 0.44], alt: "A dog in a bow tie. The couple is reflected in its eye." } },
  birthday: { library: [4, 5, 6, 7], wall: [0, 1, 2, 3], screen: [0, 6, 2, 3], closeUp: [7], present: [0, 1, 2, 3, 4, 5, 6, 7], detail: { at: [0.55, 0.49], alt: "The last slice of cake, with a cherry on top." } },
  race: { library: [4, 5, 6, 7], wall: [0, 1, 2, 3], screen: [0, 2, 3, 5], closeUp: [4], present: [0, 1, 2, 3, 4, 5, 6, 7], detail: { at: [0.5, 0.79], alt: "A dog in a headband, wearing race number 214." } },
  conference: { library: [4, 5, 6, 7], wall: [0, 1, 2, 3], screen: [0, 3, 4, 6], closeUp: [1], present: [0, 1, 2, 3, 4, 5, 6, 7], detail: { at: [0.87, 0.74], alt: "A coffee with a heart in the foam, beside a name badge." } },
  trip: { library: [4, 5, 6, 7], wall: [0, 1, 2, 3], screen: [3, 0, 1, 7], closeUp: [2], present: [0, 1, 2, 3, 4, 5, 6, 7], detail: { at: [0.5, 0.49], alt: "A yellow tram climbing a hill, with its driver at the window." } },
  work: { library: [4, 5, 6, 7], wall: [0, 1, 2, 3], screen: [3, 0, 1, 7], closeUp: [5], present: [0, 1, 2, 3, 4, 5, 6, 7], detail: { at: [0.5, 0.79], alt: "The office plant in a party hat. Someone drew a face on its pot." } },
  street: { library: [4, 5, 6, 7], wall: [0, 1, 2, 3], screen: [5, 0, 2, 4], closeUp: [6], present: [0, 1, 2, 3, 4, 5, 6, 7], detail: { at: [0.87, 0.78], alt: "A neighbour in a deckchair with a cup of tea, and a cat beside him." } },
};
