import { CAMERA_PLUS_ICON, CHECK_ICON, CLOSE_ICON, DOWN_ICON, TARGET_ICON, UP_ICON } from "../../icons";
import { raw } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import type { Setting } from "../../core/setting";

export const CHALLENGES_MAX = 12;
export const CHALLENGE_NAME_MAX = 50;

const CHALLENGE_SUGGESTIONS = [
  "The first dance",
  "A selfie with the hosts",
  "Someone laughing",
  "The best outfit",
  "The view from your seat",
  "A group photo of your table",
  "The cake",
  "Something blue",
  "The moment you’ll remember",
];

export type Challenge = { id: number; name: string; done: number; photos: number };
export type HostChallenge = { id: number; name: string };

export const CHALLENGE_STRIP_CSS = `
.event > main > #challenges { margin: var(--space-sm) 0 0; }
#challenges .head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-sm); margin-inline: max(var(--space-md), calc((100% - var(--photos)) / 2)); }
#challenges h2 { margin: 0; color: var(--muted); font: 600 13px/1.25 var(--font); }
#challenges .tally { color: var(--faint); font: 400 13px/1.25 var(--font); font-variant-numeric: tabular-nums; }
#challenges ul { display: flex; gap: var(--space-sm); margin: 0; padding: var(--space-sm) max(var(--space-md), calc((100% - var(--photos)) / 2)) var(--space-md); list-style: none; overflow-x: auto; scroll-snap-type: x proximity; scroll-padding-inline: max(var(--space-md), calc((100% - var(--photos)) / 2)); scrollbar-width: none; }
#challenges ul::-webkit-scrollbar { display: none; }
#challenges li { flex: none; display: flex; scroll-snap-align: start; }
#challenges .challenge { display: flex; align-items: center; gap: var(--space-sm); width: 11.5rem; min-height: 56px; margin: 0; padding: var(--space-sm) 12px var(--space-sm) var(--space-sm); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); border: 1px solid var(--hairline); border-radius: var(--radius-control); font: 600 14px/1.25 var(--font); text-align: left; cursor: pointer; user-select: none; -webkit-user-select: none; transition: transform 0.1s; }
#challenges .challenge:active { background: color-mix(in srgb, var(--fg) 10%, var(--raised)); box-shadow: none; transform: scale(0.97); }
#challenges .challenge:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
#challenges .mark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: var(--radius-pill); background: var(--surface-2); color: var(--muted); }
#challenges .mark svg { width: 18px; height: 18px; }
#challenges .mark .tick, #challenges .done .mark .add-icon { display: none; }
#challenges .done .mark { background: var(--accent); color: var(--accent-fg); }
#challenges .done .mark .tick { display: inline-flex; }
#challenges .mark .add-icon { display: inline-flex; }
#challenges .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
#challenges .count { color: var(--muted); font: 400 12px/1.45 var(--font); font-variant-numeric: tabular-nums; }
#challenges .prompt { min-width: 0; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
@media (min-width: 900px) { #challenges ul { flex-wrap: wrap; overflow: visible; } }
@media (prefers-reduced-motion: reduce) { #challenges .challenge { transition: none; } #challenges .challenge:active { transform: none; } }
`;

function challengeCount(photos: number): string {
  if (photos === 0) return "Be the first";
  return photos === 1 ? "1 photo" : `${photos} photos`;
}

export function ChallengeStrip({ challenges }: { challenges: Challenge[] }) {
  const done = challenges.filter((c) => c.done === 1).length;
  return (
    <section id="challenges" aria-labelledby="challenges-title">
      <div class="head">
        <h2 id="challenges-title">Photo challenges</h2>
        <span class="tally" id="challenges-tally" data-total={challenges.length}>
          {done} of {challenges.length} done
        </span>
      </div>
      <ul>
        {challenges.map((c) => (
          <li>
            <button type="button" class={c.done === 1 ? "challenge done" : "challenge"} data-album={c.id} aria-describedby={`challenge-state-${c.id}`}>
              <span class="mark">
                <span class="add-icon">{raw(CAMERA_PLUS_ICON)}</span>
                <span class="tick">{raw(CHECK_ICON)}</span>
              </span>
              <span class="text">
                <span class="prompt">{c.name}</span>
                <span class="count" data-count={c.photos}>{challengeCount(c.photos)}</span>
              </span>
              <span id={`challenge-state-${c.id}`} hidden>
                {c.done === 1 ? "Done. Tap to add another photo." : "Tap to add a photo."}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export const CHALLENGE_SECTION_CSS = `
#challenge-list > .note { margin: 0 0 var(--space-md); }
#challenge-list ol { margin: var(--space-sm) 0 var(--space-md); padding: 0; list-style: none; }
#challenge-list li { display: flex; align-items: center; gap: var(--space-xs); min-height: 56px; border-top: 1px solid var(--hairline); }
#challenge-list li:first-child { border-top: 0; }
#challenge-list li .name { flex: 1; min-width: 0; font: 600 15px/1.3 var(--font); overflow-wrap: anywhere; }
#challenge-list li form { display: flex; margin: 0; }
#challenge-list li button { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; background: transparent; box-shadow: none; color: var(--muted); border-radius: var(--radius-button); }
@media (hover: hover) { #challenge-list li button:not(:disabled):hover { background: var(--surface-2); } }
#challenge-list li button.remove { color: var(--danger-text); }
#challenge-list li button svg { width: 20px; height: 20px; }
#challenge-list li button:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
#challenge-list .challenge-add { display: flex; align-items: flex-end; gap: var(--space-sm); margin-top: var(--space-sm); }
#challenge-list .challenge-add label { flex: 1; margin: 0; }
#challenge-list .challenge-add button { width: auto; margin: 0; }
#challenge-list .suggestions { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin: var(--space-md) 0 var(--space-sm); }
#challenge-list .suggestions .label { flex: 0 0 100%; margin: 0; color: var(--muted); font: 600 13px/1.25 var(--font); letter-spacing: normal; }
#challenge-list .suggestions button { width: auto; min-height: 44px; margin: 0; padding: 0 var(--space-md); background: transparent; box-shadow: none; color: var(--fg); border: 1px solid var(--hairline-strong); border-radius: var(--radius-pill); font: 600 14px/1.2 var(--font); }
#challenge-list .suggestions button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
`;

function ChallengeSection({ eventId, challenges }: { eventId: number; challenges: HostChallenge[] }) {
  const taken = new Set(challenges.map((c) => c.name.toLowerCase()));
  const suggestions = CHALLENGE_SUGGESTIONS.filter((s) => !taken.has(s.toLowerCase()));
  const isFull = challenges.length >= CHALLENGES_MAX;
  const base = `/host/events/${eventId}/challenges`;
  return (
    <div id="challenge-list">
      <p class="note">Prompts guests see at the top of the event page. A photo added from one goes into its own album. Removing a prompt keeps its photos.</p>
      {challenges.length ? (
        <ol>
          {challenges.map((c, i) => (
            <li>
              <span class="name">{c.name}</span>
              <form method="post">
                <button type="submit" formaction={`${base}/${c.id}/up`} class="secondary move" aria-label={`Move ${c.name} up`} disabled={i === 0}>
                  {raw(UP_ICON)}
                </button>
                <button type="submit" formaction={`${base}/${c.id}/down`} class="secondary move" aria-label={`Move ${c.name} down`} disabled={i === challenges.length - 1}>
                  {raw(DOWN_ICON)}
                </button>
                <button type="submit" formaction={`${base}/${c.id}/remove`} class="danger remove" aria-label={`Remove ${c.name}`}>
                  {raw(CLOSE_ICON)}
                </button>
              </form>
            </li>
          ))}
        </ol>
      ) : null}
      {isFull ? (
        <p class="note">That’s the most you can have ({CHALLENGES_MAX}). Remove one to add another.</p>
      ) : (
        <>
          <form method="post" action={base} class="challenge-add">
            <label>
              New challenge <input type="text" name="name" maxlength={CHALLENGE_NAME_MAX} required autocomplete="off" />
            </label>
            <button type="submit">
              Add
            </button>
          </form>
          {suggestions.length ? (
            <form method="post" action={base} class="suggestions" data-item="suggestions">
              <p class="label">Suggestions</p>
              {suggestions.map((s) => (
                <button type="submit" class="secondary suggestion" name="name" value={s} aria-label={`Add ${s}`}>
                  + {s}
                </button>
              ))}
            </form>
          ) : null}
        </>
      )}
    </div>
  );
}

export function challengesSetting(count: number): Setting {
  return {
    sheet: "challenges-sheet",
    icon: TARGET_ICON,
    title: "Photo challenges",
    hint: "Give guests ideas for photos to take, like “the first dance”.",
    value: count ? String(count) : "None",
    edit: count
      ? { in: "part", covers: "#challenges", label: "Edit photo challenges" }
      : { in: "gap", title: "Add photo challenges", hint: "Ideas for guests, like “the first dance”." },
  };
}

export function ChallengesSheet({ eventId, challenges }: { eventId: number; challenges: HostChallenge[] }) {
  return (
    <dialog id="challenges-sheet" class="sheet" aria-labelledby="challenges-sheet-title">
      <SheetHeader>
        <h2 id="challenges-sheet-title">Photo challenges</h2>
      </SheetHeader>
      <ChallengeSection eventId={eventId} challenges={challenges} />
    </dialog>
  );
}
