import { circle, ellipse, line, put, shape } from "./brush";

export function groom(x: number, y: number, scale: number, suit: string, skin = suit): string {
  const hair = "M-30 -268q2 -32 32 -30q30 2 26 26q-20 -12 -58 4Z";
  const body = "M-12 -238h24v14l30 10q14 6 16 24l10 92l-24 4l-8 -52l2 146h-32l-6 -96l-8 96h-32l4 -146l-10 52l-22 -6l12 -90q2 -18 16 -24l28 -10Z";
  return put(x, y, circle(0, -262, 29, skin) + shape(hair + body, suit), scale);
}

export function bride(x: number, y: number, scale: number, hair: string, dress: string, skin = hair): string {
  const veil = shape("M-10 -290q-50 30 -74 290h60Z", "#fff", 'opacity="0.4"');
  const head = circle(0, -250, 27, skin) + shape("M-30 -246q-8 -44 30 -42q30 0 28 30q-22 -14 -34 -8q-10 6 -10 26Z", hair) + circle(-26, -262, 15, hair);
  const arms = shape("M-10 -228h20v16l22 10l8 62l-18 4l-6 -28l2 26h-38l2 -26l-6 30l-18 -4l10 -62l20 -12Z", skin);
  const gown = shape("M-22 -196q22 10 42 0l0 62q44 60 62 134h-164q14 -80 60 -134Z", dress);
  return put(x, y, veil + head + arms + gown, scale);
}

export const SKINS = ["#e2ab84", "#c98a63", "#8d5a3c", "#f0c9a8", "#a96f4a"] as const;
export const HAIRS = ["#5a3524", "#1f1512", "#c98f4a", "#8c8a88", "#7a2f1d"] as const;

type Hand = [x: number, y: number];
type Person = {
  x: number;
  y: number;
  size?: number;
  coat: string;
  skin?: string | undefined;
  hair?: string | undefined;
  hairstyle?: "short" | "long" | "bun" | "none" | undefined;
  legs?: string | null;
  left?: Hand | undefined;
  right?: Hand | undefined;
  mood?: "smile" | "laugh" | "behind";
  lean?: number;
};

const HAIR_CAP = "M-27 -164q-2 -30 27 -30t27 30q-24 -14 -54 0Z";
const HAIR_BACK = "M-28 -164q0 -33 28 -33t28 33v34q-28 12 -56 0Z";
const COAT = "M-32 -58q-4 -78 32 -80t32 80q-32 14 -64 0Z";

function face(mood: "smile" | "laugh"): string {
  const eyes = circle(-8, -162, 2.6, "#2a1b14") + circle(8, -162, 2.6, "#2a1b14");
  if (mood === "laugh") return eyes + shape("M-9 -153h18q-2 11 -9 11t-9 -11Z", "#7a2f2a");
  return eyes + line("M-7 -151q7 7 14 0", "#2a1b14", 2.6);
}

function arm(from: number, [x, y]: Hand, coat: string, skin: string): string {
  return line(`M${from} -118L${x} ${y}`, coat, 15) + circle(x, y, 8, skin);
}

// Feet at (x, y), and about 194 tall. Hands are measured from the feet too.
export function person({ x, y, size = 1, coat, skin = SKINS[0], hair = HAIRS[0], hairstyle = "short", legs = "#2b2a3a", left, right, mood = "smile", lean = 0 }: Person): string {
  const legsDrawn = legs ? line("M-11 -62L-13 -6M11 -62L13 -6", legs, 17) : "";
  const backHair = hairstyle === "long" ? shape(HAIR_BACK, hair) : "";
  const cap = mood === "behind" ? shape("M-26 -160q-4 -34 26 -34t26 34q-4 18 -26 18t-26 -18Z", hair) : shape(HAIR_CAP, hair);
  const bun = hairstyle === "bun" ? circle(0, -198, 11, hair) : "";
  const arms = (left ? arm(-24, left, coat, skin) : "") + (right ? arm(24, right, coat, skin) : "");
  const head = circle(0, -164, 25, skin) + (hairstyle === "none" ? "" : cap + bun) + (mood === "behind" ? "" : face(mood));
  return put(x, y, legsDrawn + backHair + arms + shape(COAT, coat) + head, size, lean);
}

export function partyHat(x: number, y: number, size: number, color: string, turn = 0): string {
  return put(x, y, shape("M-17 0L0 -46L17 0Q0 6 -17 0Z", color) + circle(0, -46, 7, "#fff") + line("M-10 -14L6 -20", "#fff", 4), size, turn);
}

// The heads and shoulders in front of whoever took the photo.
export function rowOfHeads(places: [x: number, y: number][], color: string, size = 1): string {
  return places.map(([x, y]) => put(x, y, circle(0, 0, 38, color) + shape("M-70 180v-60q0 -70 70 -76t70 76v60Z", color), size)).join("");
}

export function plate(x: number, y: number, width: number, rim = "#e4d8c8"): string {
  return ellipse(x, y + 5, width, width * 0.3, "#000", 'opacity="0.15"') + ellipse(x, y, width, width * 0.3, "#fffdf8") + ellipse(x, y, width * 0.72, width * 0.2, rim);
}
