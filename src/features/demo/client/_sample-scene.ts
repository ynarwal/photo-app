import type { SampleScenes } from "../scene-types";

const DEFAULT_KIND = "wedding";

export function chosenKind(address: string, scenes: SampleScenes): string {
  const picked = new URLSearchParams(address).get("for") ?? "";
  return Object.hasOwn(scenes, picked) ? picked : DEFAULT_KIND;
}

const SQUARE = 6;
const MARGIN = 4;

export function qrDrawing(squares: string): { viewBox: string; path: string } {
  const size = Math.sqrt(squares.length);
  const side = size * SQUARE + 2 * MARGIN;
  const place = (n: number) => n * SQUARE + MARGIN;
  const black = [...squares].flatMap((square, i) => (square === "1" ? [`M${place(i % size)},${place(Math.floor(i / size))}h6v6h-6z`] : []));
  return { viewBox: `0 0 ${side} ${side}`, path: black.join("") };
}
