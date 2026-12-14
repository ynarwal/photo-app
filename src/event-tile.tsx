import { raw } from "hono/html";
import { CHECK_ICON, CLOCK_ICON } from "./icons";
import { HEART, STAR } from "./event-viewer";
import { formatCount } from "./html";
import type { EventRow } from "./expiry";
import { downloadName } from "./photos";
import type { PhotoRow } from "./event-grid";

function likeLabel(name: string, count: number): string {
  return `Like photo by ${name}, ${formatCount(count)} ${count === 1 ? "like" : "likes"}`;
}

function LikeButton({ liked, count, name }: { liked: boolean; count: number; name: string }) {
  return (
    <button type="button" class="like" aria-pressed={String(liked)} aria-label={likeLabel(name, count)}>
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

const EAGER_TILES = 12;
const HIGH_PRIORITY_TILES = 6;

export function Tile({ event, photo, isHost, index, hasCover }: { event: EventRow; photo: PhotoRow; isHost: boolean; index: number; hasCover: boolean }) {
  const loading = index < EAGER_TILES ? "eager" : "lazy";
  const fetchPriority = index < HIGH_PRIORITY_TILES ? (hasCover ? "auto" : "high") : undefined;
  return (
    <figure data-album={photo.album_id ?? ""} data-pending={photo.pending === 1 ? "1" : undefined} data-mine={photo.mine === 1 ? "1" : undefined} data-starred={photo.starred === 1 ? "1" : undefined} data-comments={photo.comments}>
      <button type="button" class="open" data-id={photo.id} data-name={photo.guest_name} data-at={photo.created_at} data-taken={photo.taken_at ?? undefined} data-save-name={photo.content_type ? downloadName(event.name, photo.id, photo.content_type) : undefined} data-w={photo.width ?? undefined} data-h={photo.height ?? undefined}>
        <img src={`/e/${event.share_token}/photos/${photo.id}/thumb`} class="thumb" loading={loading} fetchpriority={fetchPriority} decoding="async" alt={`Photo by ${photo.guest_name}`} />
        <CheckBadge />
      </button>
      {photo.pending === 1 ? <PendingLabel /> : null}
      <LikeButton liked={photo.liked === 1} count={photo.likes} name={photo.guest_name} />
      {isHost ? <StarButton starred={photo.starred === 1} /> : null}
    </figure>
  );
}
