import { NO_SIGNAL, readSaveAnswer } from "../_save-answer";
import { markNotSaved, markSent } from "./drafts";
import { showFormState } from "./setting-forms";

export type SentForm = { isSaved: true; page: Document; said?: string } | { isSaved: false; hasAnswer: boolean; message: string };
export type HeldForm = { send(): Promise<SentForm>; release(isSaved: boolean): void };

async function post(action: string, body: FormData, signal: AbortSignal | undefined): Promise<SentForm> {
  try {
    const res = await fetch(action, { method: "POST", body, redirect: "follow", signal: signal ?? null });
    const text = await res.text();
    const { pathname, search } = new URL(res.url);
    const answer = readSaveAnswer({ path: pathname, search, status: res.status, contentType: res.headers.get("content-type") ?? "", body: text });
    return answer.isSaved ? { ...answer, page: new DOMParser().parseFromString(text, "text/html") } : { ...answer, hasAnswer: true };
  } catch {
    return { isSaved: false, hasAnswer: false, message: NO_SIGNAL };
  }
}

// AbortSignal.timeout doesn't follow the fake clock of the end-to-end tests.
export function giveUpAfter(ms: number): AbortSignal {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), ms);
  return abort.signal;
}

// Reads the form and turns its buttons and switches off until it is released.
export function holdForm(form: HTMLFormElement, submitter: HTMLButtonElement | null, giveUp?: AbortSignal): HeldForm {
  const action = submitter?.hasAttribute("formaction") ? submitter.formAction : form.action;
  const body = new FormData(form, submitter);
  markSent(form);
  const buttons = [...form.querySelectorAll("button")].filter((button) => !button.disabled);
  for (const b of buttons) b.disabled = true;
  if (submitter) {
    submitter.style.minWidth = `${submitter.offsetWidth}px`;
    submitter.setAttribute("aria-busy", "true");
  }
  const switches = [...form.querySelectorAll<HTMLInputElement>('input[role="switch"]')];
  for (const s of switches) {
    s.disabled = true;
    s.closest(".switch-row")?.classList.add("saving");
  }

  function release(isSaved: boolean): void {
    for (const b of buttons) b.disabled = false;
    if (submitter) {
      submitter.style.minWidth = "";
      submitter.removeAttribute("aria-busy");
    }
    for (const s of switches) {
      s.disabled = false;
      s.closest(".switch-row")?.classList.remove("saving");
      if (!isSaved && submitter === null) s.checked = !s.checked;
    }
    if (isSaved) return;
    markNotSaved(form);
    const savesOnChoice = form.querySelector('input[type="radio"]') !== null && submitter === null;
    if (savesOnChoice) form.reset();
    showFormState(form);
  }

  return { send: () => post(action, body, giveUp), release };
}

export async function sendForm(form: HTMLFormElement, submitter: HTMLButtonElement | null): Promise<SentForm> {
  const held = holdForm(form, submitter);
  const sent = await held.send();
  held.release(sent.isSaved);
  return sent;
}
