import { newShareToken, EVENT_LIFETIME_MS } from "./core/event";
import { sessionEmail } from "./core/host-session";
import { HOST_MANIFEST_PATH, installHead, raw } from "./core/html";
import { clientScriptUrl } from "./core/client-scripts";
import { Layout, renderPage, SheetHeader } from "./core/layout";
import { AppBar, HOST_THEME_COLOUR } from "./core/host-layout";

export const EVENT_NAME_MAX = 200;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDate(text: string): boolean {
  if (!DATE_PATTERN.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export async function createEvent(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  const values = { name, date };
  if (!name) return newEventPage("Please enter an event name.", values, 400);
  if (name.length > EVENT_NAME_MAX) {
    return newEventPage(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`, values, 400);
  }
  if (!date) return newEventPage("Please choose the event date.", values, 400, "date");
  if (!isRealDate(date)) return newEventPage("Please enter a valid event date.", values, 400, "date");

  const justMe = form.get("mode") === "just-me" ? 1 : 0;
  const now = Date.now();
  const created = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, just_me, plan) VALUES (?, ?, ?, ?, ?, ?, ?, 'free') RETURNING id",
  )
    .bind(email, name, date, newShareToken(), now, now + EVENT_LIFETIME_MS, justMe)
    .first<{ id: number }>();
  const flash = `event_created=1; Path=/host/events/${created!.id}; Max-Age=60; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers: { location: `/host/events/${created!.id}`, "set-cookie": flash } });
}

function NewEventPage({ error, field, values }: { error: string; field: "name" | "date"; values: { name: string; date: string } }) {
  const nameError = error && field === "name" ? error : "";
  const dateError = error && field === "date" ? error : "";
  return (
    <Layout title="New event" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} bodyClass="host">
      <AppBar title="New event" />
      <form method="post" action="/host" class="card">
        <label>
          Event name{" "}
          <input
            type="text"
            name="name"
            autofocus={!error || field === "name"}
            enterkeyhint="next"
            autocapitalize="words"
            value={values.name}
            maxlength={EVENT_NAME_MAX}
            required
            autocomplete="off"
            aria-invalid={nameError ? "true" : undefined}
            aria-describedby={nameError ? "name-error" : undefined}
          />
        </label>
        {nameError ? (
          <p id="name-error" class="field-error" role="alert">
            {nameError}
          </p>
        ) : null}
        <label>
          Date{" "}
          <input
            type="date"
            name="date"
            value={values.date}
            data-default-today={error ? undefined : ""}
            autofocus={field === "date" && !!error}
            required
            autocomplete="off"
            aria-invalid={dateError ? "true" : undefined}
            aria-describedby={dateError ? "date-error" : undefined}
          />
        </label>
        {dateError ? (
          <p id="date-error" class="field-error" role="alert">
            {dateError}
          </p>
        ) : null}
        <ModeChoice />
        <button type="submit">Create event</button>
      </form>
      <script type="module" src={clientScriptUrl("new-event")} />
    </Layout>
  );
}

export function newEventPage(error = "", values = { name: "", date: new Date().toISOString().slice(0, 10) }, status = 200, field: "name" | "date" = "name"): Promise<Response> {
  return renderPage(<NewEventPage error={error} field={field} values={values} />, status);
}

function ModeChoice() {
  return (
    <fieldset class="mode">
      <legend>Who can add photos?</legend>
      <label>
        <input type="radio" name="mode" value="everyone" checked /> Everyone can add photos
        <span class="note">Guests open the link and upload their own.</span>
      </label>
      <label>
        <input type="radio" name="mode" value="just-me" /> Just me
        <span class="note">Only you add photos. Everyone with the link can view, like and comment.</span>
      </label>
    </fieldset>
  );
}

export function NewEventSheet() {
  return (
    <dialog id="new-sheet" class="sheet" aria-labelledby="new-title">
      <form method="post" action="/host">
        <SheetHeader>
          <h2 id="new-title">New event</h2>
        </SheetHeader>
        <p class="new-sheet-hint">You’ll get a link and a QR code to share.</p>
        <label>
          Event name <input type="text" name="name" autocomplete="off" autocapitalize="words" enterkeyhint="next" maxlength={EVENT_NAME_MAX} required />
        </label>
        <label>
          Date <input type="date" name="date" autocomplete="off" value={new Date().toISOString().slice(0, 10)} data-default-today required />
        </label>
        <ModeChoice />
        <button type="submit">Create event</button>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </form>
    </dialog>
  );
}
