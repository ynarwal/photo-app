export const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/avif": "avif" };

// Every table with a photo_id column; deleting a photo or an event clears its rows in each.
export const PHOTO_TABLES = ["comments", "likes", "guest_likes", "photo_uploaders", "photo_reports"];

// Leaves out videos from when events took them, which stay stored until their event expires. The + keeps SQLite from sorting the whole event through the index on this column.
export const IS_PHOTO_SQL = "+duration_ms IS NULL";

// How many likes a row of photos has. Likes from before guest_likes are still in the likes table.
export const LIKE_COUNT_SQL = "((SELECT COUNT(*) FROM guest_likes WHERE photo_id = photos.id) + (SELECT COUNT(*) FROM likes WHERE photo_id = photos.id))";

export function slug(text: string, fallback: string): string {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return [...words].slice(0, 40).join("").replace(/-$/, "") || fallback;
}

export function attachmentHeader(filename: string): string {
  const asciiName = filename.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-zA-Z0-9.]+/g, "-").replace(/^-+/, "");
  const wellFormed = filename.replace(/\p{Cs}/gu, "�");
  // encodeURIComponent leaves ' ( ) * alone, but RFC 5987 doesn't allow them.
  const encoded = encodeURIComponent(wellFormed).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`;
}

export function downloadName(eventName: string, id: string, contentType: string): string {
  return `${slug(eventName, "photo")}-${id.slice(0, 8)}.${EXTENSIONS[contentType] ?? "jpg"}`;
}
