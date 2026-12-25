export type AfterName = "open-photo-picker" | "carry-on";

export function nameSubmitLabel(afterName: AfterName, takesClips = false): string {
  if (afterName === "carry-on") return "Save";
  return takesClips ? "Choose photos or videos" : "Choose photos";
}

type SegmenterMaker = new () => { segment(text: string): Iterable<{ segment: string }> };

// Firefox before 125 has no Intl.Segmenter, so there the first code point stands in for the first letter.
export function nameInitial(name: string, Segmenter: SegmenterMaker | undefined): string {
  const letters = Segmenter ? Array.from(new Segmenter().segment(name), (part) => part.segment) : Array.from(name);
  return (letters[0] ?? "").toUpperCase();
}
