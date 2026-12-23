export type CoverPage = { more: boolean; ids: string[] };

// One page of photo ids for the cover sheet, or null when the answer isn't one.
export function readCoverPage(answer: unknown): CoverPage | null {
  if (typeof answer !== "object" || answer === null || !("more" in answer) || !("ids" in answer)) return null;
  const { more, ids } = answer;
  if (typeof more !== "boolean" || !Array.isArray(ids)) return null;
  return { more, ids: ids.filter((id) => typeof id === "string") };
}
