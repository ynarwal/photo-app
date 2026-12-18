export type KeyAction = "next" | "toggle-pause" | "none";

const USE_SPACE_THEMSELVES = ["BUTTON", "SELECT"];

export function keyAction(key: string, focusedTag: string): KeyAction {
  if (key === "ArrowRight") return "next";
  const isSpaceTaken = USE_SPACE_THEMSELVES.includes(focusedTag);
  return key === " " && !isSpaceTaken ? "toggle-pause" : "none";
}
