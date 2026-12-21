export type AfterName = "open-photo-picker" | "carry-on";

export function nameSubmitLabel(afterName: AfterName): string {
  return afterName === "open-photo-picker" ? "Choose photos" : "Save";
}
