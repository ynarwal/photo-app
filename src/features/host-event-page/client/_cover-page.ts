export type CoverPhoto = { id: string; name: string };
export type CoverPage = { more: boolean; photos: CoverPhoto[] };

export function readCoverPage(answer: unknown): CoverPage | null {
  if (typeof answer !== "object" || answer === null || !("more" in answer) || !("ids" in answer) || !("names" in answer)) return null;
  const { more, ids, names } = answer;
  if (typeof more !== "boolean" || !Array.isArray(ids) || !Array.isArray(names)) return null;
  const photos = ids.map((id, index) => ({ id: String(id), name: String(names[index] ?? "") }));
  return { more, photos };
}
