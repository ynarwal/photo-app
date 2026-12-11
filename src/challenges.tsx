import { raw } from "hono/html";
import { sessionEmail } from "./auth";
import { badRequest, notFound } from "./html";

const CHALLENGES_PATH_PATTERN = /^\/host\/events\/(\d+)\/challenges$/;
const CHALLENGE_PATH_PATTERN = /^\/host\/events\/(\d+)\/challenges\/(\d+)\/(up|down|remove)$/;
export const CHALLENGES_MAX = 12;
const CHALLENGE_NAME_MAX = 50;

export const CHALLENGE_SUGGESTIONS = [
  "The first dance",
  "A selfie with the hosts",
  "Someone laughing",
  "The best outfit",
  "The view from your seat",
  "A group photo of your table",
  "The cake",
  "Something blue",
  "The moment you'll remember",
];

export type Challenge = { id: number; name: string; done: number };
type ChallengeAction = "up" | "down" | "remove";
type HostChallenge = { id: number; name: string };

const CAMERA_PLUS_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><path d="M12 10.5v6M9 13.5h6"/></svg>';
const CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const UP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
const DOWN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const REMOVE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

export async function loadChallenges(env: Env, eventId: number, gid: string): Promise<Challenge[]> {
  const result = await env.DB.prepare(
    `SELECT id, name, EXISTS (SELECT 1 FROM photos WHERE album_id = albums.id AND event_id = albums.event_id AND (guest_id = ?1 OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?1))) AS done
    FROM albums WHERE event_id = ?2 AND challenge_position IS NOT NULL ORDER BY challenge_position`,
  )
    .bind(gid, eventId)
    .all<Challenge>();
  return result.results;
}

export const CHALLENGE_STRIP_CSS = `
body.event > #challenges { margin: var(--space-sm) 0 0; }
#challenges .head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-sm); margin-inline: max(var(--space-md), calc((100% - var(--photos)) / 2)); }
#challenges h2 { margin: 0; color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
#challenges .tally { color: var(--muted); font-size: 0.8125rem; }
#challenges ul { display: flex; gap: var(--space-sm); margin: 0; padding: var(--space-sm) max(var(--space-md), calc((100% - var(--photos)) / 2)) 0; list-style: none; overflow-x: auto; scroll-snap-type: x proximity; scroll-padding-inline: max(var(--space-md), calc((100% - var(--photos)) / 2)); scrollbar-width: none; }
#challenges ul::-webkit-scrollbar { display: none; }
#challenges li { flex: none; scroll-snap-align: start; }
#challenges .challenge { display: flex; align-items: center; gap: var(--space-sm); width: 11.5rem; min-height: 56px; margin: 0; padding: var(--space-sm) var(--space-md) var(--space-sm) var(--space-sm); background: var(--raised); color: var(--fg); border: 1px solid var(--line); border-radius: var(--radius-control); font: 600 0.875rem/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: left; cursor: pointer; user-select: none; -webkit-user-select: none; transition: transform 0.1s; }
#challenges .challenge:active { transform: scale(0.97); }
#challenges .challenge:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
#challenges .mark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: 1px solid var(--line); border-radius: var(--radius-pill); color: var(--muted); }
#challenges .mark svg { width: 18px; height: 18px; }
#challenges .mark .tick, #challenges .done .mark .add-icon { display: none; }
#challenges .done .mark { background: var(--wrapper-cobalt); border-color: var(--wrapper-cobalt); color: var(--print-white); }
#challenges .done .mark .tick { display: inline-flex; }
#challenges .mark .add-icon { display: inline-flex; }
#challenges .prompt { flex: 1; min-width: 0; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
@media (min-width: 900px) { #challenges ul { flex-wrap: wrap; overflow: visible; } }
@media (prefers-reduced-motion: reduce) { #challenges .challenge { transition: none; } }
`;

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
              <span class="prompt">{c.name}</span>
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

// Runs inside the event page's inline script, so it can use selectAlbum, askName, pick and GUEST.
export const CHALLENGE_STRIP_SCRIPT = `
for (const button of document.querySelectorAll("#challenges .challenge")) {
  button.addEventListener("click", () => {
    selectAlbum(button.dataset.album);
    if (GUEST) { pick.click(); return; }
    askName("Who's taking these?", () => pick.click());
  });
}
function markChallengeDone(album) {
  const button = document.querySelector('#challenges .challenge[data-album="' + album + '"]');
  if (!button || button.classList.contains("done")) return;
  button.classList.add("done");
  document.getElementById("challenge-state-" + album).textContent = "Done. Tap to add another photo.";
  const tally = document.getElementById("challenges-tally");
  tally.textContent = document.querySelectorAll("#challenges .challenge.done").length + " of " + tally.dataset.total + " done";
}
`;

export const CHALLENGE_SECTION_CSS = `
#challenges { margin-top: var(--space-lg); padding-top: var(--space-md); border-top: 1px solid var(--line); }
#challenges h3 { margin: 0 0 var(--space-xs); font-size: 1.0625rem; font-weight: 600; }
#challenges ol { margin: var(--space-sm) 0 0; padding: 0; list-style: none; }
#challenges li { display: flex; align-items: center; gap: var(--space-xs); min-height: 52px; border-top: 1px solid var(--line); }
#challenges li:first-child { border-top: 0; }
#challenges li .name { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
#challenges li form { display: flex; margin: 0; }
#challenges li button { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--fg); border-radius: var(--radius-pill); }
#challenges li button:disabled { color: var(--line); }
#challenges li button.remove { color: var(--void-red); }
#challenges li button svg { width: 20px; height: 20px; }
#challenges li button:focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
#challenges .challenge-add { display: flex; align-items: flex-end; gap: var(--space-sm); margin-top: var(--space-sm); }
#challenges .challenge-add label { flex: 1; margin: 0; }
#challenges .challenge-add button { width: auto; margin: 0; }
#challenges .suggestions { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin: var(--space-md) 0 var(--space-sm); }
#challenges .suggestions .label { flex: 0 0 100%; margin: 0; color: var(--muted); font: 700 0.8125rem/1.2 var(--font-wrapper); letter-spacing: 0.06em; text-transform: uppercase; }
#challenges .suggestions button { width: auto; min-height: 40px; margin: 0; padding: 0 var(--space-md); background: transparent; color: var(--fg); border: 1px solid var(--line); border-radius: var(--radius-pill); font-size: 0.875rem; }
#challenges .suggestions button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
`;

export function ChallengeSection({ eventId, challenges }: { eventId: number; challenges: HostChallenge[] }) {
  const taken = new Set(challenges.map((c) => c.name.toLowerCase()));
  const suggestions = CHALLENGE_SUGGESTIONS.filter((s) => !taken.has(s.toLowerCase()));
  const isFull = challenges.length >= CHALLENGES_MAX;
  const base = `/host/events/${eventId}/challenges`;
  return (
    <div id="challenges">
      <h3>Photo challenges</h3>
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
                  {raw(REMOVE_ICON)}
                </button>
              </form>
            </li>
          ))}
        </ol>
      ) : null}
      {isFull ? (
        <p class="note">That's the most you can have ({CHALLENGES_MAX}). Remove one to add another.</p>
      ) : (
        <>
          <form method="post" action={base} class="challenge-add">
            <label>
              New challenge <input type="text" name="name" maxlength={CHALLENGE_NAME_MAX} required autocomplete="off" />
            </label>
            <button type="submit" class="secondary">
              Add
            </button>
          </form>
          {suggestions.length ? (
            <form method="post" action={base} class="suggestions">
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

export async function hostChallenges(env: Env, eventId: number): Promise<HostChallenge[]> {
  const result = await env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? AND challenge_position IS NOT NULL ORDER BY challenge_position")
    .bind(eventId)
    .all<HostChallenge>();
  return result.results;
}

function backToEvent(eventId: number): Response {
  return new Response(null, { status: 303, headers: { location: `/host/events/${eventId}#challenges` } });
}

async function ownedEventId(env: Env, id: string, email: string): Promise<number | null> {
  const event = await env.DB.prepare("SELECT id FROM events WHERE id = ? AND host_email = ?").bind(id, email).first<{ id: number }>();
  return event ? event.id : null;
}

function parseAction(text: string | undefined): ChallengeAction | null {
  if (text === "up" || text === "down" || text === "remove") return text;
  return null;
}

export async function challengeRoute(request: Request, env: Env, path: string): Promise<Response | null> {
  const addMatch = CHALLENGES_PATH_PATTERN.exec(path);
  if (addMatch) return addChallenge(request, env, addMatch[1]!);
  const changeMatch = CHALLENGE_PATH_PATTERN.exec(path);
  const action = parseAction(changeMatch?.[3]);
  if (!changeMatch || !action) return null;
  return changeChallenge(request, env, changeMatch[1]!, changeMatch[2]!, action);
}

async function addChallenge(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const eventId = await ownedEventId(env, id, email);
  if (eventId === null) return notFound();
  const form = await request.formData().catch(() => null);
  const name = String(form?.get("name") ?? "").trim();
  if (!name) return badRequest("Enter a challenge.");
  if (name.length > CHALLENGE_NAME_MAX) return badRequest(`Challenges must be ${CHALLENGE_NAME_MAX} characters or fewer.`);

  const existing = await env.DB.prepare("SELECT id, challenge_position AS position FROM albums WHERE event_id = ? AND lower(name) = lower(?) ORDER BY id LIMIT 1")
    .bind(eventId, name)
    .first<{ id: number; position: number | null }>();
  const isAlreadyChallenge = existing !== null && existing.position !== null;
  if (isAlreadyChallenge) return backToEvent(eventId);
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM albums WHERE event_id = ? AND challenge_position IS NOT NULL").bind(eventId).first<{ n: number }>();
  if (count!.n >= CHALLENGES_MAX) return badRequest(`You can have up to ${CHALLENGES_MAX} photo challenges.`);

  const nextPosition = "(SELECT COALESCE(MAX(challenge_position), 0) + 1 FROM albums WHERE event_id = ?)";
  if (existing) {
    await env.DB.prepare(`UPDATE albums SET challenge_position = ${nextPosition} WHERE id = ? AND event_id = ?`).bind(eventId, existing.id, eventId).run();
    return backToEvent(eventId);
  }
  await env.DB.prepare(`INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, ?, ${nextPosition})`)
    .bind(eventId, name, Date.now(), eventId)
    .run();
  return backToEvent(eventId);
}

async function changeChallenge(request: Request, env: Env, id: string, albumId: string, action: ChallengeAction): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const eventId = await ownedEventId(env, id, email);
  if (eventId === null) return notFound();
  const challenge = await env.DB.prepare("SELECT id, challenge_position AS position FROM albums WHERE id = ? AND event_id = ? AND challenge_position IS NOT NULL")
    .bind(albumId, eventId)
    .first<{ id: number; position: number }>();
  if (!challenge) return notFound();

  if (action === "remove") {
    // An album that already holds photos stays as a plain album, so guests' photos stay sorted.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM albums WHERE id = ? AND NOT EXISTS (SELECT 1 FROM photos WHERE album_id = albums.id)").bind(challenge.id),
      env.DB.prepare("UPDATE albums SET challenge_position = NULL WHERE id = ?").bind(challenge.id),
    ]);
    return backToEvent(eventId);
  }

  const neighbour = await env.DB.prepare(
    action === "up"
      ? "SELECT id, challenge_position AS position FROM albums WHERE event_id = ? AND challenge_position < ? ORDER BY challenge_position DESC LIMIT 1"
      : "SELECT id, challenge_position AS position FROM albums WHERE event_id = ? AND challenge_position > ? ORDER BY challenge_position ASC LIMIT 1",
  )
    .bind(eventId, challenge.position)
    .first<{ id: number; position: number }>();
  if (!neighbour) return backToEvent(eventId);
  await env.DB.batch([
    env.DB.prepare("UPDATE albums SET challenge_position = ? WHERE id = ?").bind(neighbour.position, challenge.id),
    env.DB.prepare("UPDATE albums SET challenge_position = ? WHERE id = ?").bind(challenge.position, neighbour.id),
  ]);
  return backToEvent(eventId);
}
