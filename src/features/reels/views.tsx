import { clientScriptUrl } from "../../core/client-scripts";
import type { Reactions } from "../../core/event";
import { raw, safeHtml } from "../../core/html";
import { BACK_ICON, CHEVRON_ICON, CLOSE_ICON, COMMENT_ICON, DELETE_ICON, DOWN_ICON, DOWNLOAD_ICON, FLAG_ICON, MUTED_ICON, PAUSE_ICON, PLAY_ICON, SOUND_ICON, UP_ICON } from "../../icons";
import { COMMENT_MAX } from "../photo-actions";

const HEART = safeHtml`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><use href="#icon-heart"/></svg>`;

function CommentsSheet() {
  return (
    <dialog id="reels-comments-sheet" class="sheet" aria-labelledby="reels-comments-title">
      <div class="sheet-header">
        <h2 id="reels-comments-title">
          Comments <span id="reels-comments-count">0</span>
        </h2>
        <button type="button" class="sheet-close cancel" aria-label="Close">
          {raw(CLOSE_ICON)}
        </button>
      </div>
      <div id="reels-comments"></div>
      <form id="reels-comment-form">
        <input type="text" id="reels-comment-input" autocomplete="off" enterkeyhint="send" maxlength={COMMENT_MAX} placeholder="Add a comment…" aria-label="Add a comment" required />
        <button type="submit">Post</button>
      </form>
    </dialog>
  );
}

function DeleteSheet() {
  return (
    <dialog id="reels-delete-sheet" class="sheet" aria-labelledby="reels-delete-title">
      <h2 id="reels-delete-title"></h2>
      <button type="button" id="reels-delete-confirm" class="danger">
        Delete
      </button>
      <button type="button" class="secondary cancel">
        Cancel
      </button>
    </dialog>
  );
}

function Rail({ isHost, reactions }: { isHost: boolean; reactions: Reactions }) {
  return (
    <div class="reels-rail">
      {reactions.likes ? (
        <button type="button" id="reels-like" aria-pressed="false" aria-label="Like">
          {raw(HEART)}
          <span class="n">0</span>
        </button>
      ) : null}
      {reactions.comments ? (
        <button type="button" id="reels-comment" aria-label="Comments">
          {raw(COMMENT_ICON)}
          <span class="n">0</span>
        </button>
      ) : null}
      <a id="reels-save" href="#" download aria-label="Download video">
        {raw(DOWNLOAD_ICON)}
      </a>
      {isHost ? null : (
        <button type="button" id="reels-report" aria-label="Report to host" hidden>
          {raw(FLAG_ICON)}
        </button>
      )}
      <button type="button" id="reels-delete" aria-label="Delete video" hidden>
        {raw(DELETE_ICON)}
      </button>
    </div>
  );
}

export function Reels({ isHost, reactions }: { isHost: boolean; reactions: Reactions }) {
  return (
    <>
      <dialog id="reels" aria-label="Videos">
        <div id="reels-strip">
          <div id="reels-before" class="reels-side" hidden>
            <img class="reel-still" alt="" fetchpriority="low" decoding="async" draggable="false" />
          </div>
          <div id="reels-list">
            <div id="reels-room"></div>
          </div>
          <div id="reels-after" class="reels-side" hidden>
            <img class="reel-still" alt="" fetchpriority="low" decoding="async" draggable="false" />
          </div>
        </div>
        <div id="reels-over">
          <button type="button" id="reels-close" class="round" aria-label="Close">
            {raw(CLOSE_ICON)}
          </button>
          <div class="reels-playback">
            <button type="button" id="reels-play" class="round" aria-label="Play">
              <span class="play">{raw(PLAY_ICON)}</span>
              <span class="pause">{raw(PAUSE_ICON)}</span>
            </button>
            <button type="button" id="reels-sound" class="round" aria-pressed="false" aria-label="Sound">
              <span class="sound">{raw(SOUND_ICON)}</span>
              <span class="muted">{raw(MUTED_ICON)}</span>
            </button>
          </div>
          <span id="reels-stopped" aria-hidden="true" hidden>
            {raw(PLAY_ICON)}
          </span>
          <span id="reels-spinner" role="img" aria-label="Loading" hidden></span>
          <div id="reels-failed" role="alert" hidden>
            <p>This device can’t play this video. You can download it and open it in another app.</p>
            <a id="reels-failed-save" href="#" download>
              Download video
            </a>
          </div>
          <div class="reels-steps">
            <button type="button" id="reels-previous" class="round" aria-label="Previous video">
              {raw(UP_ICON)}
            </button>
            <button type="button" id="reels-next" class="round" aria-label="Next video">
              {raw(DOWN_ICON)}
            </button>
          </div>
          <div class="reels-caption">
            <span id="reels-who"></span>
            <span id="reels-when"></span>
            <span id="reels-waiting" hidden>
              Waiting for the host
            </span>
          </div>
          <Rail isHost={isHost} reactions={reactions} />
          <div class="reels-track" aria-hidden="true">
            <div id="reels-progress"></div>
          </div>
          <p id="reels-announce" role="status"></p>
        </div>
        <button type="button" id="reels-left" class="round" aria-label="Previous photo or video" hidden>
          {raw(BACK_ICON)}
        </button>
        <button type="button" id="reels-right" class="round" aria-label="Next photo or video" hidden>
          {raw(CHEVRON_ICON)}
        </button>
        {reactions.comments ? <CommentsSheet /> : null}
        <DeleteSheet />
      </dialog>
      <script type="module" src={clientScriptUrl("reels")}></script>
    </>
  );
}
