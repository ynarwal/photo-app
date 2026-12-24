import { raw, trusted } from "../../core/html";
import { DELETE_ICON, MIC_ICON, PEN_ICON } from "../../icons";
import { clientScriptUrl } from "../../core/client-scripts";

export const NOTE_MAX = 1000;
export const VOICE_MAX_SECONDS = 60;

export const GUESTBOOK_CSS = `
#guestbook { display: none; }
body.guestbook-open #guestbook { display: block; max-width: var(--column); margin: 0 auto; padding: var(--space-md) var(--space-md) 0; }
body.guestbook-open :is(#grid, #empty, #empty-mine, #chips, #highlights-note, #new-photos, #digest-open, #filter-btn, #select-toggle, .welcome) { display: none; }
body.guestbook-open:has(#gb-empty:not([hidden])) #create-event { display: none; }
#guestbook .gb-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm) var(--space-md); }
#guestbook h2 { margin: 0; font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; text-wrap: balance; overflow-wrap: normal; }
#guestbook .hint { margin: var(--space-sm) 0 var(--space-md); color: var(--muted); line-height: 1.6; text-wrap: pretty; }
#guestbook #gb-status:empty { margin: 0; }
#gb-write { display: inline-flex; align-items: center; gap: var(--space-sm); width: auto; margin: 0; padding: 0 18px 0 14px; }
#gb-write svg, #gb-record svg { width: 20px; height: 20px; flex: none; }
#gb-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-sm); }
#gb-list li { padding: 12px var(--space-md) var(--space-md); border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); color: var(--fg); }
#gb-list .meta { display: flex; align-items: center; gap: var(--space-sm); min-height: 32px; }
#gb-list .who { min-width: 0; font: 600 14px/1.4 var(--font); }
#gb-list time { color: var(--faint); font: 500 12px/1.4 var(--mono); white-space: nowrap; }
#gb-list .body { margin: 0; line-height: 1.6; white-space: pre-wrap; text-wrap: pretty; }
#gb-list .voice { display: flex; align-items: center; gap: var(--space-sm); margin-top: var(--space-sm); }
#gb-list audio { flex: 1; min-width: 0; height: 40px; }
#gb-list button.speed { flex: none; width: auto; min-width: 48px; min-height: 44px; margin: 0; padding: 0 var(--space-sm); border-color: var(--hairline); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; }
#gb-list .len { color: var(--muted); font: 500 13px/1 var(--mono); font-variant-numeric: tabular-nums; }
#gb-list button.remove { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; min-height: 44px; margin: -6px -10px -6px auto; padding: 0; border: 0; background: transparent; color: var(--muted); }
#gb-list button.remove:hover { color: var(--danger-text); }
#gb-list button.remove svg { width: 20px; height: 20px; }
.tab-count { margin-left: 2px; color: var(--faint); font: 500 12px/1 var(--mono); font-variant-numeric: tabular-nums; }
.tab[aria-pressed="true"] .tab-count { color: var(--muted); }
#gb-empty { max-width: 30ch; margin: 48px auto; color: var(--muted); line-height: 1.6; text-align: center; text-wrap: balance; }
#gb-sheet label { margin: var(--space-md) 0 var(--space-sm); color: var(--muted); font: 600 13px/1.25 var(--font); }
#gb-sheet textarea { display: block; width: 100%; min-height: 8rem; padding: 14px var(--space-md); font: 400 16px/1.5 var(--font); resize: vertical; }
#gb-sheet textarea[aria-invalid="true"] { border-color: var(--danger-text); }
#gb-count { margin: var(--space-sm) 0 0; color: var(--faint); font: 500 12px/1.4 var(--mono); text-align: right; font-variant-numeric: tabular-nums; }
#gb-room-left { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
#gb-or { display: flex; align-items: center; gap: var(--space-md); margin: var(--space-md) 0 0; color: var(--muted); font-size: 13px; }
#gb-or::before, #gb-or::after { content: ""; flex: 1; border-top: 1px solid var(--hairline); }
#gb-sheet #gb-record { display: flex; align-items: center; justify-content: center; gap: var(--space-sm); }
#gb-timer { display: flex; align-items: center; justify-content: center; gap: var(--space-sm); margin: var(--space-lg) 0 var(--space-sm); font: 500 30px/1 var(--mono); letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
#gb-timer small { color: var(--faint); font-size: 13px; letter-spacing: normal; }
#gb-timer .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--danger-text); animation: gb-pulse 1.2s ease-in-out infinite; }
@keyframes gb-pulse { 50% { opacity: 0.3; } }
@media (prefers-reduced-motion: reduce) { #gb-timer .dot { animation: none; } }
#gb-recorder .hint, #gb-review .hint { text-align: center; }
#gb-preview { display: block; width: 100%; margin: var(--space-md) 0 var(--space-sm); }
`;

export function GuestbookTab({ count }: { count: number }) {
  return (
    <button type="button" class="tab" id="guestbook-tab" aria-pressed="false" aria-controls="guestbook">
      Guestbook{" "}
      <span id="guestbook-tab-count" class="tab-count" hidden={count === 0}>
        {count}
      </span>
    </button>
  );
}

const OPEN_FROM_HASH = trusted('if (location.hash === "#guestbook") document.body.classList.add("guestbook-open");');

export function Guestbook({ token, isHost }: { token: string; isHost: boolean }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: OPEN_FROM_HASH }} />
      <section id="guestbook" aria-labelledby="guestbook-title" data-token={token} data-host={isHost ? "1" : "0"} data-voice-max={String(VOICE_MAX_SECONDS)}>
        <div class="gb-head">
          <h2 id="guestbook-title">Guestbook</h2>
          <button type="button" id="gb-write">
            {raw(PEN_ICON)}
            Leave a note
          </button>
        </div>
        {isHost ? (
          <a id="gb-download" href={`/e/${token}/guestbook.zip`} download>
            Download the guestbook
          </a>
        ) : null}
        <p class="hint">Notes and voice messages for the hosts. Everyone in the event can read them.</p>
        <p id="gb-status" class="hint" role="status"></p>
        <ol id="gb-list"></ol>
        <template id="gb-delete-icon">{raw(DELETE_ICON)}</template>
        <p id="gb-empty" hidden>
          No notes yet. Be the first to leave one.
        </p>
      </section>
      <dialog id="gb-sheet" class="sheet" aria-labelledby="gb-sheet-title">
        <div class="sheet-header">
          <h2 id="gb-sheet-title">Leave a note</h2>
          <button type="button" id="gb-cancel" class="text">
            Cancel
          </button>
        </div>
        <form id="gb-note-form" novalidate>
          <label for="gb-note">For the hosts</label>
          <textarea id="gb-note" autocomplete="off" maxlength={NOTE_MAX} rows={5} placeholder="Write something they’ll want to keep…" aria-describedby="gb-count gb-error"></textarea>
          <p id="gb-count">
            0 / {NOTE_MAX}
          </p>
          <p id="gb-room-left" role="status"></p>
          <p id="gb-error" class="error" role="alert" hidden></p>
          <button type="submit" id="gb-send-note">
            Send note
          </button>
        </form>
        <div id="gb-voice-entry" hidden>
          <p id="gb-or">or</p>
          <button type="button" id="gb-record" class="secondary">
            {raw(MIC_ICON)}
            Record a voice message
          </button>
        </div>
        <div id="gb-recorder" hidden>
          <p id="gb-timer" role="timer" aria-live="off">
            <span class="dot" aria-hidden="true"></span>
            <span id="gb-elapsed">0:00</span>
            <small>/ 1:00</small>
          </p>
          <p class="hint">Recording. It stops by itself at one minute.</p>
          <button type="button" id="gb-stop">
            Stop
          </button>
        </div>
        <div id="gb-review" hidden>
          <audio id="gb-preview" controls></audio>
          <p id="gb-voice-error" class="error" role="alert" hidden></p>
          <button type="button" id="gb-send-voice">
            Send voice message
          </button>
          <button type="button" id="gb-rerecord" class="secondary">
            Record again
          </button>
          <button type="button" id="gb-back" class="secondary">
            Write a note instead
          </button>
        </div>
      </dialog>
      {isHost ? (
        <dialog id="gb-delete-sheet" class="sheet" aria-labelledby="gb-delete-title" aria-describedby="gb-delete-hint">
          <h2 id="gb-delete-title">Delete this message for everyone?</h2>
          <p id="gb-delete-hint" class="hint">
            This can’t be undone.
          </p>
          <button type="button" id="gb-delete-confirm" class="danger">
            Delete message
          </button>
          <button type="button" id="gb-delete-cancel" class="secondary" autofocus>
            Cancel
          </button>
        </dialog>
      ) : null}
      <script type="module" src={clientScriptUrl("guestbook")} />
    </>
  );
}
