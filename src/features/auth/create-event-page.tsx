import { clientScriptUrl } from "../../core/client-scripts";
import { HOST_PAGE_TRANSITION, SHARE_ORIGIN, homeLink, qrSvg, raw } from "../../core/html";
import { Layout, renderPage } from "../../core/layout";
import { NearbyScripts } from "../../pages/nearby-scripts";
import { TABLE_SIGN_CSS } from "../../pages/table-sign";
import { EVENT_NAME_MAX } from "../host-home";
import { FREE_LIMIT } from "../plans";
import { LONG_NAME_CHARS } from "../print-kit";

export const NEW_EVENT = "/host/new";

// Why no email was sent. It never says whether the address has an account.
export type SignInRefusal = { message: string; status: 400 | 429 | 502 };

// The name never leaves the browser: it has no `name`, and the new event form picks it up from there.
export function createEventPage(emailToCorrect: string, refusal: SignInRefusal | null): Promise<Response> {
  return renderPage(
    <Layout title="Create your event" css={CREATE_EVENT_CSS} bodyClass="create" head={raw(HOST_PAGE_TRANSITION)}>
      <header>{raw(homeLink())}</header>
      <main data-nearby-script={clientScriptUrl("create-event")}>
        <form method="post" action="/login">
          <h1>Create your event</h1>
          <p class="lead">We’ll email you a link to carry on.</p>
          <input type="hidden" name="next" value={NEW_EVENT} />
          <label data-needs-script hidden>
            What’s it called?
            <input id="event-name" type="text" maxlength={EVENT_NAME_MAX} data-long-after={LONG_NAME_CHARS} autocomplete="off" autocapitalize="words" enterkeyhint="next" />
          </label>
          <label>
            Email
            <input
              type="email"
              name="email"
              value={emailToCorrect || undefined}
              autofocus={emailToCorrect !== "" || refusal !== null}
              autocapitalize="off"
              autocomplete="email"
              required
              aria-invalid={refusal?.status === 400 ? "true" : undefined}
              aria-describedby={refusal ? "email-error" : undefined}
            />
          </label>
          {refusal ? (
            <p id="email-error" class="field-error" role="alert">
              {refusal.message}
            </p>
          ) : null}
          <button type="submit">Email me a sign-in link</button>
          <p class="small">Free for up to {FREE_LIMIT} guests. There’s no password to make up.</p>
        </form>
        <div class="table" aria-hidden="true">
          <img class="scene" src="/e/demo/scenes/table.svg" alt="" />
          <div class="sign">
            <b>Your event</b>
            <div class="sign-code">{raw(qrSvg(`${SHARE_ORIGIN}/demo`))}</div>
            <p>Scan to add your photos</p>
          </div>
        </div>
      </main>
      <NearbyScripts />
    </Layout>,
    refusal?.status,
  );
}

// On phones the form comes first, because Safari on an iPhone can leave a field lower down under the keyboard.
const CREATE_EVENT_CSS = `
body.create { display: flex; flex-direction: column; box-sizing: border-box; max-width: none; min-height: 100vh; min-height: 100dvh; margin: 0; padding: 0; }
.create > header { display: flex; align-items: center; min-height: 60px; padding: env(safe-area-inset-top) 20px 0; border-bottom: 1px solid var(--hairline); }
.create main { display: grid; flex: 1; grid-template-rows: auto 1fr; margin: 0; padding: 0; }
.create .table { position: relative; min-height: 292px; overflow: hidden; }
.create .scene { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; object-position: 50% 100%; }
${TABLE_SIGN_CSS}
.create .sign { bottom: 22px; width: 176px; padding: 18px 14px 14px; }
.create .sign b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.create .sign b.long { font-size: 20px; -webkit-line-clamp: 3; }
.create .sign-code { width: 104px; margin: 12px auto 10px; }
.create form { box-sizing: border-box; width: 100%; max-width: 28rem; margin: 0 auto; padding: 22px 20px 28px; }
.create h1 { margin: 0 0 var(--space-xs); font: 300 40px/1.05 var(--font-display); letter-spacing: normal; }
.create .lead { margin: 0 0 18px; color: var(--muted); font: 400 17px/1.5 var(--font); text-wrap: pretty; }
.create form label:has(> input) { margin: 0 0 20px; color: var(--fg); font: 600 15px/1.3 var(--font); }
.create form label:has(+ .field-error) { margin-bottom: 0; }
.create .field-error { margin-bottom: 20px; }
.create form label[hidden] { display: none; }
.create form input { max-width: none; font-size: 18px; }
.create form button { width: 100%; min-height: 52px; margin: 0; }
.create .small { margin: 14px 0 0; color: var(--muted); font: 400 14px/1.5 var(--font); }
@media (min-width: 900px) {
  .create main { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr; }
  .create .table { order: -1; min-height: 640px; }
  .create .sign { bottom: 21%; width: 270px; padding: 28px 22px 22px; }
  .create .sign b { font-size: 40px; }
  .create .sign b.long { font-size: 28px; }
  .create .sign-code { width: 160px; }
  .create form { align-self: center; padding: 48px 40px; }
  .create h1 { font-size: 60px; }
}
@media (min-width: 600px) and (max-width: 899px) and (max-height: 480px) {
  .create main { grid-template-columns: 5fr 7fr; grid-template-rows: 1fr; }
  .create .table { order: -1; }
  .create .sign { top: 24px; bottom: auto; }
}
`;
