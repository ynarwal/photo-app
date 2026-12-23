export type CoverPage = { more: boolean; ids: string[] };

export function readCoverPage(answer: unknown): CoverPage | null {
  if (typeof answer !== "object" || answer === null || !("more" in answer) || !("ids" in answer)) return null;
  const { more, ids } = answer;
  if (typeof more !== "boolean" || !Array.isArray(ids)) return null;
  return { more, ids: ids.filter((id) => typeof id === "string") };
}
