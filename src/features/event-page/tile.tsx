import { CHECK_ICON, CLOCK_ICON, PLAY_ICON } from "../../icons";
import { HEART, STAR } from "./viewer";
import { formatCount, raw } from "../../core/html";
import { clipLength, spokenClipLength } from "../../core/clip-words";
import type { EventRow } from "../../core/event";
import { downloadName } from "../../core/photos";
import type { PhotoRow } from "./page";

function likeLabel(kind: "photo" | "video", name: string, count: number): string {
  return `Like ${kind} by ${name}, ${formatCount(count)} ${count === 1 ? "like" : "likes"}`;
}

function LikeButton({ kind, liked, count, name }: { kind: "photo" | "video"; liked: boolean; count: number; name: string }) {
  return (
    <button type="button" class="like" aria-pressed={String(liked)} aria-label={likeLabel(kind, name, count)}>
      {raw(HEART)}
      <span class="n">{formatCount(count)}</span>
    </button>
  );
}

function StarButton({ starred }: { starred: boolean }) {
  return (
    <button type="button" class="star" aria-pressed={String(starred)} aria-label="Highlight">
      {raw(STAR)}
    </button>
  );
}

function PendingLabel() {
  return <small class="pending" role="img" aria-label="Waiting for the host">{raw(CLOCK_ICON)}</small>;
}

function CheckBadge() {
  return (
    <span class="check" aria-hidden="true">
      {raw(CHECK_ICON)}
    </span>
  );
}

function ClipMark({ durationMs }: { durationMs: number }) {
  return (
    <span class="clip-mark" aria-hidden="true">
      {raw(PLAY_ICON)}
      {clipLength(durationMs)}
    </span>
  );
}

const EAGER_TILES = 12;
const HIGH_PRIORITY_TILES = 6;

export function Tile({ event, photo, isHost, hasLikes, index, eagerTiles = EAGER_TILES }: { event: EventRow; photo: PhotoRow; isHost: boolean; hasLikes: boolean; index: number; eagerTiles?: number }) {
  const loading = index < eagerTiles ? "eager" : "lazy";
  const durationMs = photo.duration_ms ?? null;
  const kind = durationMs === null ? "photo" : "video";
  const alt = durationMs === null ? `Photo by ${photo.guest_name}` : `Video by ${photo.guest_name}, ${spokenClipLength(durationMs)}`;
  const fetchPriority = index < HIGH_PRIORITY_TILES ? "high" : undefined;
  return (
    <figure data-album={photo.album_id ?? ""} data-pending={photo.pending === 1 ? "1" : undefined} data-mine={photo.mine === 1 ? "1" : undefined} data-starred={photo.starred === 1 ? "1" : undefined} data-comments={photo.comments}>
      <button type="button" class="open" data-id={photo.id} data-name={photo.guest_name} data-at={photo.created_at} data-taken={photo.taken_at ?? undefined} data-save-name={photo.content_type ? downloadName(event.name, photo.id, photo.content_type) : undefined} data-w={photo.width ?? undefined} data-h={photo.height ?? undefined} data-clip={durationMs ?? undefined} data-bytes={durationMs === null ? undefined : (photo.original_bytes ?? undefined)}>
        <img src={`/e/${event.share_token}/photos/${photo.id}/thumb`} class="thumb" loading={loading} fetchpriority={fetchPriority} decoding="async" alt={alt} />
        <CheckBadge />
        {durationMs === null ? null : <ClipMark durationMs={durationMs} />}
      </button>
      {photo.pending === 1 ? <PendingLabel /> : null}
      {hasLikes ? <LikeButton kind={kind} liked={photo.liked === 1} count={photo.likes} name={photo.guest_name} /> : null}
      {isHost ? <StarButton starred={photo.starred === 1} /> : null}
    </figure>
  );
}
