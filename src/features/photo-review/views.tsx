import { clipLength } from "../../core/clip-words";
import { formatCount } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";
import type { PhotosRow } from "../../core/db-rows.generated";
import { FLAG_LABELS, type Flag } from "../ai-check";

export type HeldPhoto = Pick<PhotosRow, "id" | "guest_name" | "duration_ms">;
export type PendingPhoto = HeldPhoto & { flag: Flag | null };
export type ReportedPhoto = HeldPhoto & { reports: number };

export const PHOTO_REVIEW_CSS = `
#review-link { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); min-height: 48px; margin: 0 0 var(--space-md); padding: 8px 20px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); color: var(--fg); font: 600 15px/1.3 var(--font); text-decoration: none; }
#review-link svg { flex: none; width: 20px; height: 20px; color: var(--muted); }
.pending-photo { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px 0; border-top: 1px solid var(--hairline); font: 600 15px/1.3 var(--font); }
.pending-photo img { width: 56px; height: 56px; border-radius: var(--radius-button); object-fit: cover; }
.pending-photo span { flex: 1 1 calc(100% - 68px); min-width: 0; }
.pending-photo small { display: block; color: var(--muted); font: 400 13px/1.5 var(--font); }
.pending-photo form { flex: 1; }
.pending-photo form button { width: 100%; margin: 0; }
.card.review > form { margin: 0 0 var(--space-md); }
.card.review > .note { margin: 0 0 var(--space-md); font: 400 13px/1.5 var(--font); }
.pending-photo > button.danger { flex: 1; padding: 0; }
@media (min-width: 600px) {
  .pending-photo span { flex: 1 1 0; }
  .pending-photo form, .pending-photo > button.danger { flex: none; }
  .pending-photo > button.danger { padding: 0 20px; }
}
[data-settling] button:not(.view-pending) { animation: settle var(--settle) linear; }
@keyframes settle { from { opacity: 0.38; } }
.held-photo .held-stamp { flex: none; display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--surface-2); color: var(--muted); font: 500 12px/1 var(--mono); }
.held-photo span { flex: 1 1 0; }
`;

function kindOf(photo: HeldPhoto): "photo" | "video" {
  return photo.duration_ms === null ? "photo" : "video";
}

function ClipLine({ durationMs }: { durationMs: number | null }) {
  return durationMs === null ? null : <small>Video, {clipLength(durationMs)}</small>;
}

export function ReviewLink({ count }: { count: number }) {
  return (
    <a id="review-link" href="#to-review">
      <span>
        <b>{formatCount(count)}</b> waiting for you to review
      </span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </a>
  );
}

export function ReviewCard({ event, pending }: { event: OwnedEvent; pending: PendingPhoto[] }) {
  const approvable = pending.filter((p) => p.flag === null || p.flag === "unchecked");
  const isLeavingSomeOut = approvable.length > 0 && approvable.length < pending.length;
  return (
    <div class="card review" id="to-review">
      <h2>To review ({formatCount(pending.length)})</h2>
      {approvable.length > 0 ? (
        <form method="post" action={`/host/events/${event.id}/review/all/approve`}>
          <input type="hidden" name="photos" value={approvable.map((p) => p.id).join(",")} />
          <button type="submit" class="secondary">
            Approve all
          </button>
        </form>
      ) : null}
      {isLeavingSomeOut ? <p class="note">Approve all leaves out photos that may be inappropriate. Approve those one at a time.</p> : null}
      {pending.map((p) => (
        <div class="pending-photo" data-review={`review/${p.id}`}>
          <button type="button" class="view-pending" data-id={p.id} data-name={p.guest_name} data-clip={p.duration_ms ?? undefined} aria-label={`View ${kindOf(p)} by ${p.guest_name}`}>
            <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" loading="lazy" decoding="async" />
          </button>
          <span>
            {p.guest_name}
            <ClipLine durationMs={p.duration_ms} />
            {p.flag ? <small>{FLAG_LABELS[p.flag]}</small> : null}
          </span>
          <form method="post" action={`/host/events/${event.id}/review/${p.id}/approve`}>
            <button type="submit" class="secondary" aria-label={`Approve ${kindOf(p)} by ${p.guest_name}`}>
              Approve
            </button>
          </form>
          <button
            type="button"
            class="danger delete-pending"
            data-id={p.id}
            data-name={p.guest_name}
            data-clip={p.duration_ms ?? undefined}
            data-action={`/host/events/${event.id}/review/${p.id}/delete`}
            aria-label={`Delete ${kindOf(p)} by ${p.guest_name}`}
          >
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}

// Photos from guests past the plan's guest limit: only the host and the guest who added each one see them.
export function HeldCard({ event, held, limit }: { event: OwnedEvent; held: HeldPhoto[]; limit: number }) {
  return (
    <div class="card review held">
      <h2>Held for you ({formatCount(held.length)})</h2>
      <p class="note">
        These came from guests who joined after your plan’s {formatCount(limit)} guests. Only you and the guest who added each photo can see it.
      </p>
      {held.map((p) => (
        <div class="pending-photo held-photo">
          <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" width="56" height="56" loading="lazy" decoding="async" />
          <span>
            {p.guest_name}
            <ClipLine durationMs={p.duration_ms} />
          </span>
          <strong class="held-stamp">Held</strong>
        </div>
      ))}
    </div>
  );
}

export function ReportedCard({ event, reported }: { event: OwnedEvent; reported: ReportedPhoto[] }) {
  return (
    <div class="card review reported" id="reported-photos">
      <h2>Reported by guests ({formatCount(reported.length)})</h2>
      {reported.map((p) => (
        <div class="pending-photo" data-review={`reports/${p.id}`}>
          <button
            type="button"
            class="view-pending"
            data-id={p.id}
            data-name={p.guest_name}
            data-clip={p.duration_ms ?? undefined}
            data-list="reports"
            aria-label={`View ${kindOf(p)} by ${p.guest_name}`}
          >
            <img src={`/e/${event.share_token}/photos/${p.id}/thumb`} alt="" width="56" height="56" loading="lazy" decoding="async" />
          </button>
          <span>
            {p.guest_name}
            <ClipLine durationMs={p.duration_ms} />
            <small class="report-count">
              Reported by {formatCount(p.reports)} {p.reports === 1 ? "guest" : "guests"}
            </small>
          </span>
          <form method="post" action={`/host/events/${event.id}/reports/${p.id}/keep`}>
            <button type="submit" class="secondary" aria-label={`Keep ${kindOf(p)} by ${p.guest_name}`}>
              Keep
            </button>
          </form>
          <button
            type="button"
            class="danger delete-pending"
            data-clip={p.duration_ms ?? undefined}
            data-action={`/host/events/${event.id}/reports/${p.id}/delete`}
            aria-label={`Delete ${kindOf(p)} by ${p.guest_name}`}
          >
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}

export function ReviewSheet({ event }: { event: OwnedEvent }) {
  return (
    <dialog id="review-sheet" class="sheet" aria-labelledby="review-title" data-photo-base={`/e/${event.share_token}/photos/`} data-host-base={`/host/events/${event.id}/`}>
      <SheetHeader>
        <h2 id="review-title">Photo to review</h2>
      </SheetHeader>
      <img id="review-photo" alt="" />
      <video id="review-clip" controls playsinline preload="metadata" hidden></video>
      <form method="post" id="review-approve">
        <button type="submit">Approve</button>
      </form>
      <button type="button" id="review-delete" class="danger delete-pending">
        Delete
      </button>
    </dialog>
  );
}

export function ReviewDeleteSheet() {
  return (
    <dialog id="review-delete-sheet" class="sheet" aria-labelledby="review-delete-title" aria-describedby="review-delete-note">
      <SheetHeader>
        <h2 id="review-delete-title">Delete this photo?</h2>
      </SheetHeader>
      <p id="review-delete-note" class="note">
        It’s removed for good. This can’t be undone.
      </p>
      <form method="post" id="review-delete-form">
        <button type="submit" class="danger">
          Delete photo
        </button>
      </form>
      <button type="button" class="secondary cancel" autofocus>
        Cancel
      </button>
    </dialog>
  );
}
