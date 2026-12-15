import { formatCount, notFound } from "./core/html";
import { SheetHeader } from "./core/layout";
import { removePhoto } from "./features/photo-actions";
import type { OwnedEvent } from "./core/host-session";

export const REVIEW_PATH_PATTERN = /^\/host\/events\/(\d+)\/review\/(all|[0-9a-f-]{36})\/(approve|delete)$/;
export const HOST_REPORT_PATH_PATTERN = /^\/host\/events\/(\d+)\/reports\/([0-9a-f-]{36})\/(keep|delete)$/;

export type PendingPhoto = { id: string; guest_name: string };
export type ReportedPhoto = { id: string; guest_name: string; reports: number };

export function ReviewCard({ event, pending }: { event: OwnedEvent; pending: PendingPhoto[] }) {
  return (
    <div class="card review">
      <h2>To review ({formatCount(pending.length)})</h2>
      <form method="post" action={`/host/events/${event.id}/review/all/approve`}>
        <button type="submit" class="secondary">
          Approve all
        </button>
      </form>
      {pending.map((p) => (
        <div class="pending-photo">
          <button type="button" class="view-pending" data-id={p.id} data-name={p.guest_name} aria-label={`View photo by ${p.guest_name}`}>
            <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" loading="lazy" decoding="async" />
          </button>
          <span>{p.guest_name}</span>
          <form method="post" action={`/host/events/${event.id}/review/${p.id}/approve`}>
            <button type="submit" class="secondary">
              Approve
            </button>
          </form>
          <button type="button" class="danger delete-pending" data-id={p.id} data-name={p.guest_name} aria-label={`Delete photo by ${p.guest_name}`}>
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}

// Photos from guests past the plan's guest limit: only the host and the guest who added each one see them.
export function HeldCard({ event, held, limit }: { event: OwnedEvent; held: PendingPhoto[]; limit: number }) {
  return (
    <div class="card review held">
      <h2>Held for you ({formatCount(held.length)})</h2>
      <p class="note">
        These came from guests who joined after your plan’s {formatCount(limit)} guests. Only you and the guest who added each photo can see it.
      </p>
      {held.map((p) => (
        <div class="pending-photo held-photo">
          <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" width="56" height="56" loading="lazy" decoding="async" />
          <span>{p.guest_name}</span>
          <strong class="held-stamp">Held</strong>
        </div>
      ))}
    </div>
  );
}

export function ReportedCard({ event, reported }: { event: OwnedEvent; reported: ReportedPhoto[] }) {
  return (
    <div class="card review reported">
      <h2>Reported by guests ({formatCount(reported.length)})</h2>
      {reported.map((p) => (
        <div class="pending-photo">
          <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" width="56" height="56" loading="lazy" decoding="async" />
          <span>{p.guest_name}</span>
          <form method="post" action={`/host/events/${event.id}/reports/${p.id}/keep`}>
            <button type="submit" class="secondary" aria-label={`Keep photo by ${p.guest_name}`}>
              Keep
            </button>
          </form>
          <form method="post" action={`/host/events/${event.id}/reports/${p.id}/delete`}>
            <button type="submit" class="danger" aria-label={`Delete photo by ${p.guest_name}`}>
              Delete
            </button>
          </form>
        </div>
      ))}
    </div>
  );
}

export function ReviewSheet({ event }: { event: OwnedEvent }) {
  return (
    <dialog id="review-sheet" class="sheet" aria-labelledby="review-title" data-photo-base={`/e/${event.share_token}/photos/`} data-review-base={`/host/events/${event.id}/review/`}>
      <SheetHeader>
        <h2 id="review-title">Photo to review</h2>
      </SheetHeader>
      <img id="review-photo" alt="" />
      <form method="post" id="review-approve">
        <button type="submit">Approve</button>
      </form>
      <form method="post" id="review-delete">
        <button type="submit" class="danger">
          Delete
        </button>
      </form>
    </dialog>
  );
}

export function ReviewDeleteSheet({ event }: { event: OwnedEvent }) {
  return (
    <dialog id="review-delete-sheet" class="sheet" aria-labelledby="review-delete-title" data-review-base={`/host/events/${event.id}/review/`}>
      <SheetHeader>
        <h2 id="review-delete-title">Delete this photo?</h2>
      </SheetHeader>
      <p class="note">It’s removed for good. This can’t be undone.</p>
      <form method="post" id="review-delete-form">
        <button type="submit" class="danger">
          Delete photo
        </button>
      </form>
      <button type="button" class="secondary cancel">
        Cancel
      </button>
    </dialog>
  );
}

export async function reviewPhoto(env: Env, event: OwnedEvent, target: string, action: string): Promise<Response> {
  const back = new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
  if (action === "approve") {
    const approved = await env.DB.prepare("UPDATE photos SET approved = 1 WHERE event_id = ? AND approved = 0 AND (? = 'all' OR id = ?)")
      .bind(event.id, target, target)
      .run();
    return approved.meta.changes === 0 && target !== "all" ? notFound() : back;
  }
  if (target === "all") return notFound();
  const pending = await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ? AND event_id = ? AND approved = 0").bind(target, event.id).first();
  if (!pending) return notFound();
  const removed = await removePhoto(env, event, target);
  return removed.status === 204 ? back : removed;
}

export async function resolveReport(env: Env, event: OwnedEvent, photoId: string, action: string): Promise<Response> {
  const back = new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
  if (action === "delete") {
    const removed = await removePhoto(env, event, photoId);
    return removed.status === 204 ? back : removed;
  }
  const kept = await env.DB.prepare(
    "UPDATE photo_reports SET resolved_at = ? WHERE photo_id IN (SELECT id FROM photos WHERE id = ? AND event_id = ?) AND resolved_at IS NULL",
  )
    .bind(Date.now(), photoId, event.id)
    .run();
  return kept.meta.changes === 0 ? notFound() : back;
}
