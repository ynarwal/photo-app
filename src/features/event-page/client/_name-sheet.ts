export type AfterName = "open-photo-picker" | "carry-on";

export function nameSubmitLabel(afterName: AfterName, takesClips = false): string {
  if (afterName === "carry-on") return "Save";
  return takesClips ? "Choose photos or videos" : "Choose photos";
}
