export type Comment = { id: number; name: string; body: string; at: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseLike(value: unknown): { liked: boolean; likes: number } | null {
  if (!isRecord(value) || typeof value.liked !== "boolean" || typeof value.count !== "number") return null;
  return { liked: value.liked, likes: value.count };
}

export function parseComment(value: unknown): Comment | null {
  if (!isRecord(value)) return null;
  const { id, guest_name, body, created_at } = value;
  const isComment = typeof id === "number" && typeof guest_name === "string" && typeof body === "string" && typeof created_at === "number";
  return isComment ? { id, name: guest_name, body, at: created_at } : null;
}

export function parseComments(value: unknown): Comment[] | null {
  if (!isRecord(value) || !Array.isArray(value.comments)) return null;
  return value.comments.flatMap((comment) => parseComment(comment) ?? []);
}
