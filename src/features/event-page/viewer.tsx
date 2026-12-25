import { raw, safeHtml } from "../../core/html";
import { ALBUM_ICON, BACK_ICON, CHEVRON_ICON, CLOSE_ICON, COMMENT_ICON, COPY_ICON, COVER_ICON, DELETE_ICON, DOWNLOAD_ICON, FLAG_ICON, MORE_ICON, MUTED_ICON, PAUSE_ICON, PLAY_ICON, SOUND_ICON } from "../../icons";
import { COMMENT_MAX } from "../photo-actions";
import type { Reactions } from "../../core/event";

const SYMBOL_ATTRS = safeHtml`viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"`;
// The paths live once in the page's icon sprite; every tile and button just points at them.
export const HEART = safeHtml`<svg ${SYMBOL_ATTRS}><use href="#icon-heart"/></svg>`;
export const STAR = safeHtml`<svg ${SYMBOL_ATTRS}><use href="#icon-star"/></svg>`;

function CommentsPanel() {
  return (
    <>
      <div id="comments-scrim" hidden></div>
      <section id="comments-panel" role="dialog" aria-label="Comments">
        <div class="panel-head">
          <h2>
            Comments <span id="comment-count">0</span>
          </h2>
          <button type="button" id="comments-close" class="secondary" aria-label="Close comments">
            {raw(CLOSE_ICON)}
          </button>
        </div>
        <div id="comments"></div>
        <form id="comment-form">
          <input type="text" id="comment-input" autocomplete="off" enterkeyhint="send" maxlength={COMMENT_MAX} placeholder="Add a comment…" aria-label="Add a comment" required />
          <span id="comment-chars" hidden></span>
          <button type="submit">Post</button>
        </form>
      </section>
    </>
  );
}

function VideoControls() {
  return (
    <div id="video-controls" hidden>
      <span id="video-stopped" aria-hidden="true" hidden>
        {raw(PLAY_ICON)}
      </span>
      <span id="video-spinner" role="img" aria-label="Loading" hidden></span>
      <div class="video-track" aria-hidden="true">
        <div id="video-progress"></div>
      </div>
      <div class="video-playback">
        <button type="button" id="video-play" class="round" aria-label="Play">
          <span class="play">{raw(PLAY_ICON)}</span>
          <span class="pause">{raw(PAUSE_ICON)}</span>
        </button>
        <button type="button" id="video-sound" class="round" aria-pressed="false" aria-label="Sound">
          <span class="sound">{raw(SOUND_ICON)}</span>
          <span class="muted">{raw(MUTED_ICON)}</span>
        </button>
      </div>
      <div id="video-failed" role="alert" hidden>
        <p>This device can’t play this video. You can download it and open it in another app.</p>
        <a id="video-failed-save" href="#" download>
          Download video
        </a>
      </div>
    </div>
  );
}

export function Viewer({ isHost, reactions }: { isHost: boolean; reactions: Reactions }) {
  return (
    <dialog id="viewer" aria-label="Photo">
      <div class="col">
        <button type="button" id="close" class="round" aria-label="Close">
          {raw(CLOSE_ICON)}
        </button>
        <div id="stage">
          <div class="slide" id="slide-prev" hidden>
            <img class="side-placeholder" alt="" draggable="false" />
            <img id="prev-img" alt="" fetchpriority="low" decoding="async" draggable="false" />
          </div>
          <div class="slide" id="slide-full">
            <img id="placeholder" alt="" draggable="false" />
            <img id="full" alt="" fetchpriority="high" decoding="async" draggable="false" />
            <VideoControls />
          </div>
          <div class="slide" id="slide-next" hidden>
            <img class="side-placeholder" alt="" draggable="false" />
            <img id="next-img" alt="" fetchpriority="low" decoding="async" draggable="false" />
          </div>
        </div>
        <button type="button" id="prev" class="step" aria-label="Previous photo">
          {raw(BACK_ICON)}
        </button>
        <button type="button" id="next" class="step" aria-label="Next photo">
          {raw(CHEVRON_ICON)}
        </button>
        {reactions.comments ? <CommentsPanel /> : null}
        <p id="highlight-note" role="status"></p>
        <p id="photo-announce" role="status"></p>
        <div id="viewer-bar">
          <div class="info">
            <div class="who-box">
              <span id="who"></span>
              <span class="when-line">
                <span id="when"></span>
                {reactions.likes ? <button type="button" id="liked-by" aria-label="Liked by" hidden></button> : null}
              </span>
              <span id="position"></span>
              <span id="waiting-note" hidden>
                The host hasn’t approved this yet. Only you can see it for now.
              </span>
            </div>
            <div class="actions">
              {reactions.comments ? (
                <button type="button" id="comments-btn" class="pill" aria-label="Comments">
                  {raw(COMMENT_ICON)}
                  <span class="label">Comment</span>
                  <span class="n" id="comments-btn-count">
                    0
                  </span>
                </button>
              ) : null}
              {reactions.likes ? (
                <button type="button" id="like-full" class="pill like" aria-pressed="false" aria-label="Like">
                  {raw(HEART)}
                  <span class="label" id="like-label">Likes</span>
                  <span class="n">0</span>
                </button>
              ) : null}
              {isHost ? (
                <button type="button" id="star-full" class="pill star" aria-pressed="false" aria-label="Highlight">
                  {raw(STAR)}
                </button>
              ) : null}
              {isHost ? (
                <button type="button" id="use-as-cover" class="pill" aria-label="Use as cover">
                  {raw(COVER_ICON)}
                  <span class="label">Use as cover</span>
                </button>
              ) : null}
              {isHost ? (
                <button type="button" id="add-to-album" class="pill" aria-label="Add to album">
                  {raw(ALBUM_ICON)}
                  <span class="label">Add to album</span>
                </button>
              ) : null}
              <button type="button" id="delete" class="pill" aria-label="Delete photo" hidden={!isHost}>
                {raw(DELETE_ICON)}
                <span class="label">Delete</span>
              </button>
              {isHost ? null : (
                <button type="button" id="report" class="pill" aria-label="Report to host" hidden>
                  {raw(FLAG_ICON)}
                  <span class="label">Report to host</span>
                </button>
              )}
              <button type="button" id="copy-link" class="pill" aria-label="Copy link to photo">
                {raw(COPY_ICON)}
                <span class="label">Copy link</span>
              </button>
              <a id="download" class="pill" href="#" download aria-label="Download">
                {raw(DOWNLOAD_ICON)}
                <span class="label">Download</span>
              </a>
              {isHost ? (
                <button type="button" id="more-btn" class="pill" aria-label="More" aria-haspopup="dialog">
                  {raw(MORE_ICON)}
                  <span class="label">More</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <dialog id="delete-sheet" aria-labelledby="delete-title">
        <button type="button" id="delete-x" class="sheet-x" aria-label="Close">
          {raw(CLOSE_ICON)}
        </button>
        <p id="delete-title"></p>
        <button type="button" id="delete-confirm" class="danger">
          Delete
        </button>
        <button type="button" id="delete-cancel" class="secondary" autofocus>
          Cancel
        </button>
      </dialog>
      {isHost ? <MoreSheet /> : <ReportSheet />}
      {isHost && reactions.comments ? <CommentDeleteSheet /> : null}
      {isHost ? (
        <dialog id="album-pick-sheet" class="sheet" aria-labelledby="album-pick-title">
          <div class="sheet-header">
            <h2 id="album-pick-title">Add to album</h2>
            <button type="button" id="album-pick-close" class="sheet-close" aria-label="Close">
              {raw(CLOSE_ICON)}
            </button>
          </div>
          <p id="album-pick-empty" class="hint" hidden>
            No albums yet. Make one from Filter and sort.
          </p>
          <ul id="album-pick-list"></ul>
        </dialog>
      ) : null}
      {reactions.likes ? (
        <dialog id="likers-sheet" class="sheet" aria-labelledby="likers-title">
          <div class="sheet-header">
            <h2 id="likers-title">Liked by</h2>
            <button type="button" id="likers-close" class="sheet-close" aria-label="Close">
              {raw(CLOSE_ICON)}
            </button>
          </div>
          <ul id="likers"></ul>
        </dialog>
      ) : null}
    </dialog>
  );
}

function CommentDeleteSheet() {
  return (
    <dialog id="comment-delete-sheet" class="sheet" aria-labelledby="comment-delete-title" aria-describedby="comment-delete-hint">
      <h2 id="comment-delete-title">Delete this comment for everyone?</h2>
      <p id="comment-delete-hint" class="hint">
        This can’t be undone.
      </p>
      <button type="button" id="comment-delete-confirm" class="danger">
        Delete comment
      </button>
      <button type="button" class="secondary cancel" autofocus>
        Cancel
      </button>
    </dialog>
  );
}

function ReportSheet() {
  return (
    <dialog id="report-sheet" class="sheet" aria-labelledby="report-title" aria-describedby="report-hint">
      <h2 id="report-title">Report this photo?</h2>
      <p id="report-hint" class="hint">
        The host will be told and can take a look.
      </p>
      <p id="report-error" class="error" role="alert" hidden></p>
      <button type="button" id="report-confirm" class="danger">
        Report
      </button>
      <button type="button" class="secondary cancel">
        Cancel
      </button>
    </dialog>
  );
}

// On phones these stand in for the host's buttons of the same id, which only fit in the bar on a computer.
const MORE_CHOICES = [
  { action: "use-as-cover", icon: COVER_ICON, label: "Use as cover", name: "Use as cover", look: "secondary" },
  { action: "add-to-album", icon: ALBUM_ICON, label: "Add to album", name: "Add to album", look: "secondary" },
  { action: "copy-link", icon: COPY_ICON, label: "Copy link", name: "Copy link to photo", look: "secondary" },
  { action: "delete", icon: DELETE_ICON, label: "Delete", name: "Delete photo", look: "danger" },
];

function MoreSheet() {
  return (
    <dialog id="more-sheet" class="sheet" aria-labelledby="more-title">
      <div class="sheet-header">
        <h2 id="more-title">More</h2>
        <button type="button" id="more-close" class="sheet-close" aria-label="Close">
          {raw(CLOSE_ICON)}
        </button>
      </div>
      {MORE_CHOICES.map(({ action, icon, label, name, look }) => (
        <button type="button" class={`more-choice ${look}`} data-action={action} aria-label={name}>
          {raw(icon)}
          {label}
        </button>
      ))}
    </dialog>
  );
}

export function CoverView({ src }: { src: string }) {
  return (
    <dialog id="cover-view" aria-label="Cover photo">
      <button type="button" aria-label="Close">
        {raw(CLOSE_ICON)}
      </button>
      <img src={src} alt="Cover photo" loading="lazy" />
    </dialog>
  );
}
