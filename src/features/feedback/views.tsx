import { CROWD_DOTS } from "../../app-icon";
import { clientScriptUrl } from "../../core/client-scripts";
import { ALBERT_FONT_PRELOAD, ALUMNI_FONT_PRELOAD, SHARE_ORIGIN, escapeHtml, homeLink, previewTags, raw, safeHtml } from "../../core/html";
import { Layout, renderPage } from "../../core/layout";
import { siteFooter } from "../../pages/landing";
import { demoPath } from "../demo";
import { ANSWER_MAX, EMAIL_MAX, KINDS, KIND_NAMES, MESSAGE_MAX, type FeedbackField, type FeedbackValues, type Refusal, type SentNote } from "./note";

export const FEEDBACK_CSS = `
.feedback main { overflow-x: clip; }
.landing.feedback main > * { margin-block: 0; }
.feedback .column { width: min(100% - 32px, 35rem); margin-inline: auto; }
.feedback .intro { padding-top: clamp(24px, 5vw, 64px); }
.feedback h1 { margin: 0; font: 300 clamp(44px, 5vw, 72px)/1 var(--font-display); letter-spacing: normal; text-wrap: balance; }
.feedback .intro p { margin: var(--space-md) 0 0; color: var(--muted); font: 400 18px/1.5 var(--font); text-wrap: pretty; }
.feedback #stage { position: relative; padding-block: 132px 128px; }
.feedback #crowd { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; pointer-events: none; }
.feedback .shoulders { fill: none; stroke: var(--dim); stroke-width: 8; stroke-linecap: round; }
.feedback .look-1 .shoulders { stroke: var(--fg); }
.feedback .look-1 .head { fill: var(--dim); stroke: var(--bg); stroke-width: 1.5; }
.feedback .look-2 .shoulders { stroke: color-mix(in srgb, var(--dim) 60%, var(--bg)); }
.feedback .look-2 .head { fill: var(--faint); }
.feedback .look-3 .shoulders { stroke: var(--faint); }
.feedback .head { fill: var(--fg); }
.feedback #crowd, .feedback .camera circle { transition: opacity var(--dur-base) var(--ease); }
.feedback .note-card { position: relative; padding: 20px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-2); }
.feedback .kinds { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); min-width: 0; margin: 0; padding: 3px; border: 0; border-radius: var(--radius-pill); background: var(--surface-2); box-shadow: var(--shadow-recess); }
.feedback .kinds::before { content: ""; position: absolute; inset-block: 3px; left: 3px; width: calc((100% - 6px) / 3); border-radius: var(--radius-pill); background: var(--surface-3); box-shadow: var(--shadow-key); transition: transform var(--dur-base) var(--ease); }
.feedback .kinds:has(label:nth-of-type(2) :checked)::before { transform: translateX(100%); }
.feedback .kinds:has(label:nth-of-type(3) :checked)::before { transform: translateX(200%); }
.feedback .kinds label { position: relative; display: grid; place-items: center; min-height: 44px; margin: 0; border-radius: var(--radius-pill); color: var(--muted); font: 600 13px/1.25 var(--font); text-align: center; cursor: pointer; transition: color var(--dur-fast) var(--ease); }
.feedback .kinds label:has(:checked) { color: var(--fg); }
.feedback .kinds label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 2px; }
.feedback .kinds input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
@media (hover: hover) { .feedback .kinds label:hover { color: var(--fg); } }
.feedback .opening { display: block; margin: var(--space-lg) 0 0; color: var(--fg); font: 300 40px/1.04 var(--font-display); }
.feedback .opening span { display: none; }
${KIND_NAMES.map((kind) => `.feedback form:has([value="${kind}"]:checked) .opening .${kind}`).join(", ")} { display: inline; }
.feedback textarea { display: block; width: 100%; max-height: 50vh; field-sizing: content; resize: none; font: 400 22px/1.32 var(--font); }
.feedback #message { min-height: calc(3 * 1.32em + 16px); margin: 0; padding: var(--space-sm) 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
.feedback .note-card #message:focus-visible { outline: none; }
.feedback .note-card:has(#message:focus-visible) { outline: 2px solid var(--fg); outline-offset: 2px; }
.feedback .reply-to { display: block; margin: var(--space-md) 0 0; padding-top: var(--space-md); border-top: 1px solid var(--hairline); color: var(--muted); font: 600 13px/1.25 var(--font); }
.feedback .reply-to input { max-width: none; }
.feedback .reply-to small { font-weight: 400; color: var(--faint); font-size: 13px; }
.feedback .field-error { margin: var(--space-sm) 0 0; color: var(--danger-text); font: 400 13px/1.5 var(--font); }
.feedback button { width: 100%; min-height: 52px; margin: var(--space-md) 0 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }
.feedback #stage:has(#sent) { padding-block: 48px clamp(72px, 8vw, 120px); }
.feedback .camera { display: block; width: 240px; margin: 0 0 var(--space-xl); color: var(--fg); fill: currentColor; }
.feedback .camera .lens { fill: var(--gold); transform-box: fill-box; transform-origin: center; }
.feedback .camera.gathering circle { opacity: 0; }
.feedback .camera.lit .lens { animation: lens-pop 420ms cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes lens-pop { from { transform: scale(0); } }
.landing.feedback #sent { padding-inline: 0; }
.landing.feedback #sent h2 { max-width: none; font: 300 40px/1.04 var(--font-display); }
.feedback #sent h2:focus { outline: none; }
.feedback #sent > p { margin: var(--space-md) 0 0; color: var(--muted); font: 400 17px/1.5 var(--font); }
.feedback blockquote { max-height: 14rem; margin: var(--space-lg) 0 0; padding: 0; overflow: auto; font: 400 22px/1.32 var(--font); white-space: pre-wrap; }
.feedback .follow-up { margin-top: var(--space-xl); }
.feedback .follow-up label { margin: 0; color: var(--fg); font: 600 20px/1.25 var(--font); }
.feedback .follow-up textarea { min-height: 84px; margin-top: 12px; padding: 14px 16px; font-size: 17px; }
.feedback .again { display: inline-flex; align-items: center; min-height: 44px; margin-top: var(--space-md); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
.feedback .flash { position: fixed; inset: 0; z-index: 9; background: #ffffff; pointer-events: none; opacity: 0; }
@media (forced-colors: active) { .feedback .kinds label:has(:checked) { outline: 2px solid Highlight; } .feedback .note-card { border: 1px solid; } }
`;

export type FeedbackView = { kind: "form"; values: FeedbackValues; refusal: Refusal | null } | { kind: "sent"; note: SentNote };

const TITLE = "Send feedback: everyone.camera";
const DESCRIPTION = "Tell us what you wish everyone.camera could do, what went wrong or what you loved. The person who makes it reads every note.";
const HEAD = safeHtml`<meta name="description" content="${escapeHtml(DESCRIPTION)}"><link rel="canonical" href="${escapeHtml(SHARE_ORIGIN)}/feedback">${previewTags(TITLE, DESCRIPTION)}${ALBERT_FONT_PRELOAD}${ALUMNI_FONT_PRELOAD}`;

export function feedbackPage(view: FeedbackView, isHost: boolean, status = 200): Promise<Response> {
  return renderPage(
    <Layout title={TITLE} head={raw(HEAD)} css={FEEDBACK_CSS} bodyClass="landing feedback">
      <header class="band">
        <div class="brand">
          {raw(homeLink())}
          <a href={isHost ? "/host" : "/login"}>{isHost ? "Your events" : "Sign in"}</a>
        </div>
      </header>
      <main>
        <div class="intro column">
          <h1>Everyone’s listening</h1>
          <p>Tell us what’s missing, what broke or what you loved. The person who makes this reads every note.</p>
        </div>
        <div id="stage">
          <svg id="crowd" aria-hidden="true"></svg>
          {view.kind === "sent" ? <Sent note={view.note} /> : <NoteForm values={view.values} refusal={view.refusal} />}
        </div>
      </main>
      {raw(siteFooter(demoPath("wedding")))}
      <script type="module" src={clientScriptUrl("feedback")}></script>
    </Layout>,
    status,
  );
}

function NoteForm({ values, refusal }: { values: FeedbackValues; refusal: Refusal | null }) {
  const invalid = (field: FeedbackField) => (refusal?.field === field ? { "aria-invalid": "true", "aria-describedby": "form-error", autofocus: true } : {});
  return (
    <form id="note" class="note-card column" method="post" action="/feedback" novalidate>
      <fieldset class="kinds" aria-label="What kind of note is it?">
        {KIND_NAMES.map((kind) => (
          <label>
            <input type="radio" name="kind" value={kind} checked={values.kind === kind} data-example={`${KINDS[kind].example}…`} /> {KINDS[kind].label}
          </label>
        ))}
      </fieldset>
      <label class="opening" for="message">
        {KIND_NAMES.map((kind) => (
          <span class={kind}>{KINDS[kind].opening}</span>
        ))}
      </label>
      <textarea id="message" name="message" rows={3} autocomplete="off" maxlength={MESSAGE_MAX} required placeholder={`${KINDS[values.kind].example}…`} {...invalid("message")}>
        {values.message}
      </textarea>
      <label class="reply-to">
        Your email, if you’d like to hear back <small>(optional)</small>
        <input type="email" name="email" value={values.email} maxlength={EMAIL_MAX} autocomplete="off" autocapitalize="off" {...invalid("email")} />
      </label>
      <p id="form-error" class="field-error" role="alert" hidden={refusal === null}>
        {refusal?.error}
      </p>
      <button type="submit">Send feedback</button>
    </form>
  );
}

const CAMERA_LEFT = Math.min(...CROWD_DOTS.map(({ x, r }) => x - r));
const CAMERA_TOP = Math.min(...CROWD_DOTS.map(({ y, r }) => y - r));
const CAMERA_WIDTH = Math.max(...CROWD_DOTS.map(({ x, r }) => x + r)) - CAMERA_LEFT;
const CAMERA_HEIGHT = Math.max(...CROWD_DOTS.map(({ y, r }) => y + r)) - CAMERA_TOP;

function Camera() {
  return (
    <svg class="camera" viewBox={`${CAMERA_LEFT} ${CAMERA_TOP} ${CAMERA_WIDTH} ${CAMERA_HEIGHT}`} aria-hidden="true">
      {CROWD_DOTS.map(({ x, y, r, isLens }) => (
        <circle cx={x} cy={y} r={r} class={isLens ? "lens" : "person"} />
      ))}
    </svg>
  );
}

function Sent({ note }: { note: SentNote }) {
  const { opening, followUp } = KINDS[note.kind];
  const isAnswered = note.answer !== null;
  return (
    <section id="sent" class="column" aria-labelledby="sent-title">
      <Camera />
      <h2 id="sent-title" tabindex={-1}>
        {isAnswered ? "That helps. Thank you." : "Got it. You’re in the picture."}
      </h2>
      <p>{isAnswered ? "Both parts are on their way to the person who makes this." : "This is on its way to the person who makes this:"}</p>
      <blockquote tabindex={0}>
        {opening} {note.message}
      </blockquote>
      {isAnswered ? null : (
        <form class="follow-up" method="post" action="/feedback/answer" novalidate>
          <input type="hidden" name="token" value={note.token} />
          <label>
            {followUp}
            <textarea name="answer" rows={2} autocomplete="off" maxlength={ANSWER_MAX}></textarea>
          </label>
          <p id="form-error" class="field-error" role="alert" hidden></p>
          <button type="submit">Add this to my note</button>
        </form>
      )}
      <a class="again" href="/feedback">
        Tell us something else
      </a>
    </section>
  );
}
