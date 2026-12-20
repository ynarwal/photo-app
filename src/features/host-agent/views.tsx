import { clientScriptUrl } from "../../core/client-scripts";
import { raw } from "../../core/html";
import { CHECK_ICON } from "../../icons";
import { MESSAGE_MAX } from "./protocol";

export const ASSISTANT_CSS = `
.assistant { max-width: var(--column); margin: 0 0 var(--space-lg); padding: 20px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.assistant h2 { margin: 0 0 12px; color: var(--fg); font: 600 15px/1.3 var(--font); text-wrap: balance; }
.assistant-log { display: flex; flex-direction: column; gap: 12px; max-height: 60vh; margin: 0; padding: 0; overflow-y: auto; overscroll-behavior: contain; list-style: none; }
.assistant-log:not(:empty) { margin: 0 0 var(--space-md); }
.assistant-log li { max-width: 40rem; color: var(--fg); font: 400 15px/1.6 var(--font); overflow-wrap: anywhere; white-space: pre-line; }
.assistant-log .asked { padding: 8px 12px; border-radius: var(--radius-control); background: var(--surface-2); }
.assistant-log .asked:not(:first-child) { margin-top: var(--space-sm); }
.assistant-log .problem { color: var(--danger-text); }
.assistant-log .step { display: grid; grid-template-columns: 20px 1fr; gap: 0 12px; white-space: normal; }
.assistant-log .step > :not(.mark) { grid-column: 2; }
.assistant-log .mark { display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; margin-top: 2px; border: 1.5px solid var(--faint); border-radius: 50%; color: var(--bg); }
.assistant-log .mark svg { display: none; width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.assistant-log .label { font-weight: 600; }
.assistant-log .detail { color: var(--muted); font-size: 13px; line-height: 1.5; }
.assistant-log .detail:empty { display: none; }
.assistant-log .step[data-state="working"] .mark { border-color: var(--fg); border-right-color: transparent; animation: spin 700ms linear infinite; }
.assistant-log .step[data-state="done"] .mark { border-color: var(--fg); background: var(--fg); }
.assistant-log .step[data-state="done"] .mark svg { display: block; }
.assistant-log .step[data-state="failed"] .mark { border-color: var(--danger-text); }
.assistant-log .step[data-state="failed"] .detail { color: var(--danger-text); }
.assistant-log .choices { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-sm); }
.assistant-log .choices:empty { display: none; }
.assistant-log .choices a { display: inline-flex; align-items: center; min-height: 44px; color: var(--fg); font-weight: 600; text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.assistant-log :is(button, a):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.assistant form { margin: 0; }
.assistant textarea { display: block; width: 100%; max-width: none; min-height: 80px; resize: vertical; font-size: 16px; line-height: 1.5; }
.assistant-examples { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin: 12px 0 0; }
body.host .assistant-examples button { width: auto; max-width: 100%; margin: 0; padding: 8px 12px; border-color: transparent; background: var(--surface-2); box-shadow: none; color: var(--fg); font: 400 14px/1.4 var(--font); text-align: left; }
body.host .assistant-examples button:active { background: var(--line); }
.assistant-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 12px var(--space-md); margin: 12px 0 0; }
.assistant-foot button { flex: none; width: auto; margin: 0; }
.assistant-foot .note { flex: 1 1 18rem; margin: 0; color: var(--faint); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
@media (hover: hover) { body.host .assistant-examples button:hover { background: var(--line); } }
@media (prefers-reduced-motion: reduce) { .assistant-log .step[data-state="working"] .mark { animation-duration: 2s; } }
`;

type AssistantProps = { endpoint: string; title: string; placeholder: string; examples: string[]; note: string };

function Assistant({ endpoint, title, placeholder, examples, note }: AssistantProps) {
  return (
    <section class="assistant" id="assistant" aria-labelledby="assistant-title" data-endpoint={endpoint} hidden>
      <h2 id="assistant-title">{title}</h2>
      <ol class="assistant-log" id="assistant-log" aria-live="polite" aria-label="Conversation"></ol>
      <form id="assistant-form">
        <textarea name="message" autocomplete="off" rows={2} maxlength={MESSAGE_MAX} placeholder={placeholder} aria-labelledby="assistant-title" aria-describedby="assistant-note" enterkeyhint="send" required></textarea>
        <div class="assistant-examples" id="assistant-examples">
          {examples.map((example) => (
            <button type="button" class="secondary">
              {example}
            </button>
          ))}
        </div>
        <div class="assistant-foot">
          <button type="submit" class="secondary">
            Ask
          </button>
          <p class="note" id="assistant-note">
            {note}
          </p>
        </div>
      </form>
      <template id="assistant-step">
        <li class="step">
          <span class="mark" aria-hidden="true">
            {raw(CHECK_ICON)}
          </span>
          <span class="label"></span>
          <span class="detail"></span>
          <div class="choices"></div>
        </li>
      </template>
      <script type="module" src={clientScriptUrl("assistant")} />
    </section>
  );
}

export function NewEventAssistant() {
  return (
    <Assistant
      endpoint="/host/agent"
      title="Describe your event"
      placeholder="What is it, when is it, and who is coming?"
      examples={["Garden wedding for Priya and Tom on 14 March, about 80 people", "Maya’s 30th next Saturday, drinks at our place"]}
      note="AI sets it up and can make mistakes. It sees what you type here, not your other events."
    />
  );
}

export function EventAssistant({ eventId }: { eventId: number }) {
  return (
    <Assistant
      endpoint={`/host/events/${eventId}/agent`}
      title="Ask for a change"
      placeholder="What would you like to set up or change?"
      examples={["Write a warm welcome note", "Add six photo challenges that suit this event", "Turn off comments"]}
      note="AI makes the changes and can make mistakes. It sees this event’s settings and counts, not photos or what guests write."
    />
  );
}
