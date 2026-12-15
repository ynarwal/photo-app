import { raw, styleText, trusted } from "../../core/html";
import { DELETE_ICON, MIC_ICON, PEN_ICON } from "../../icons";
import { clientScriptUrl } from "../../core/client-scripts";

export const NOTE_MAX = 1000;
export const VOICE_MAX_SECONDS = 60;

const GUESTBOOK_CSS = `
#guestbook { display: none; }
body.guestbook-open #guestbook { display: block; max-width: var(--column); margin: 0 auto; padding: var(--space-md) var(--space-md) 0; }
body.guestbook-open :is(#grid, #empty, #chips, #highlights-note, #new-photos, #digest, #filter-btn, #select-toggle, .welcome, .event-cover) { display: none; }
#guestbook .gb-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); }
#guestbook h2 { margin: 0; font: 800 1.375rem/1.1 var(--font-wrapper); letter-spacing: 0.02em; text-transform: uppercase; }
#guestbook .hint { margin: var(--space-xs) 0 var(--space-md); color: var(--muted); }
#gb-write { display: inline-flex; align-items: center; gap: var(--space-sm); width: auto; min-height: 48px; margin: 0; padding: 0 var(--space-lg); }
#gb-write svg, #gb-record svg { width: 20px; height: 20px; flex: none; }
#gb-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-sm); }
#gb-list li { padding: var(--space-md); border-radius: var(--radius-control); background: var(--body-raised); color: var(--print-white); }
@media (prefers-color-scheme: light) { #gb-list li { background: transparent; color: var(--fg); border: 1px solid var(--line); } }
#gb-list .meta { display: flex; align-items: center; gap: var(--space-sm); min-height: 32px; }
#gb-list .who { font-weight: 600; font-size: 1.0625rem; line-height: 1.3; min-width: 0; }
#gb-list time { color: var(--muted); font-size: 0.875rem; white-space: nowrap; }
#gb-list .body { margin: var(--space-xs) 0 0; white-space: pre-wrap; }
#gb-list .voice { display: flex; align-items: center; gap: var(--space-sm); margin-top: var(--space-sm); }
#gb-list audio { flex: 1; min-width: 0; height: 40px; }
#gb-list button.speed { flex: none; width: auto; min-width: 48px; min-height: 44px; margin: 0; padding: 0 var(--space-sm); font: 700 0.875rem/1 var(--font-counter); font-variant-numeric: tabular-nums; }
#gb-list .len { color: var(--muted); font: 700 0.875rem/1 var(--font-counter); font-variant-numeric: tabular-nums; }
#gb-list button.remove { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; min-height: 44px; margin: -6px -10px -6px auto; padding: 0; border: 0; background: transparent; color: var(--muted); }
#gb-list button.remove:hover { color: var(--void-red); }
#gb-list button.remove svg { width: 20px; height: 20px; }
.tab-count { color: var(--muted); font-variant-numeric: tabular-nums; }
.tab[aria-pressed="true"] .tab-count { color: inherit; opacity: 0.7; }
#gb-empty { margin: var(--space-xl) 0; color: var(--muted); text-align: center; }
#gb-sheet label { margin: var(--space-md) 0 var(--space-xs); font-weight: 600; }
#gb-sheet textarea { display: block; width: 100%; min-height: 8rem; padding: 12px var(--space-md); border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--raised); color: var(--fg); font: inherit; font-size: 16px; resize: vertical; }
#gb-sheet textarea:focus { outline: none; border-color: var(--wrapper-cobalt); }
#gb-sheet textarea[aria-invalid="true"] { border-color: var(--void-red); }
#gb-count { margin: var(--space-xs) 0 0; color: var(--muted); font-size: 0.875rem; text-align: right; font-variant-numeric: tabular-nums; }
#gb-or { display: flex; align-items: center; gap: var(--space-md); margin: var(--space-md) 0 0; color: var(--muted); font-size: 0.875rem; }
#gb-or::before, #gb-or::after { content: ""; flex: 1; border-top: 1px solid var(--line); }
#gb-sheet #gb-record { display: flex; align-items: center; justify-content: center; gap: var(--space-sm); }
#gb-timer { display: flex; align-items: center; justify-content: center; gap: var(--space-sm); margin: var(--space-lg) 0 var(--space-sm); font: 700 2rem/1 var(--font-counter); font-variant-numeric: tabular-nums; }
#gb-timer small { color: var(--muted); font-size: 1rem; }
#gb-timer .dot { width: 12px; height: 12px; border-radius: 50%; background: var(--void-red); animation: gb-pulse 1.2s ease-in-out infinite; }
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
      <style>{raw(styleText(GUESTBOOK_CSS))}</style>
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
          <textarea id="gb-note" autocomplete="off" maxlength={NOTE_MAX} rows={5} placeholder="Write something they’ll want to keep…" aria-describedby="gb-count"></textarea>
          <p id="gb-count" aria-live="polite">
            0 / {NOTE_MAX}
          </p>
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
        <dialog id="gb-delete-sheet" class="sheet" aria-labelledby="gb-delete-title">
          <h2 id="gb-delete-title">Delete this message for everyone?</h2>
          <p class="hint">This can’t be undone.</p>
          <button type="button" id="gb-delete-confirm" class="danger">
            Delete message
          </button>
          <button type="button" id="gb-delete-cancel" class="secondary">
            Cancel
          </button>
        </dialog>
      ) : null}
      <script type="module" src={clientScriptUrl("guestbook")} />
    </>
  );
}
