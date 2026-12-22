import { isHeic } from "./_prepare";

export function cantOpenMessage(file: File): string {
  return "This browser can’t open " + file.name + ". Try again from your phone’s camera roll.";
}

// Why a picked file can't be shared, or null when it can be tried.
export function refusalMessage(file: File, maxBytes: number): string | null {
  const isOtherFile = file.type !== "" && !file.type.startsWith("image/");
  if (isOtherFile) return file.name + " isn’t a photo, so it can’t be shared.";
  if (file.type === "" && !isHeic(file)) return cantOpenMessage(file);
  if (file.size > maxBytes) return file.name + " is over 25 MB, which is too big to share.";
  return null;
}
