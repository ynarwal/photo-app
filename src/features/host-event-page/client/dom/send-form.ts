import { NO_SIGNAL, readSaveAnswer } from "../_save-answer";

export type SentForm = { isSaved: true; page: Document } | { isSaved: false; message: string };

async function post(action: string, body: FormData): Promise<SentForm> {
  try {
    const res = await fetch(action, { method: "POST", body, redirect: "follow" });
    const text = await res.text();
    const answer = readSaveAnswer({ path: new URL(res.url).pathname, status: res.status, contentType: res.headers.get("content-type") ?? "", body: text });
    return answer.isSaved ? { isSaved: true, page: new DOMParser().parseFromString(text, "text/html") } : answer;
  } catch {
    return { isSaved: false, message: NO_SIGNAL };
  }
}

// Sends a setting's form and waits for the page it saves back to. A refused switch or choice goes back to what is saved, and typed text stays.
export async function sendForm(form: HTMLFormElement, submitter: HTMLButtonElement | null): Promise<SentForm> {
  const hasOwnAction = submitter?.hasAttribute("formaction") ?? false;
  const action = hasOwnAction ? submitter!.formAction : form.action;
  const body = new FormData(form, submitter);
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
  const sent = await post(action, body);
  for (const b of buttons) b.disabled = false;
  if (submitter) {
    submitter.style.minWidth = "";
    submitter.removeAttribute("aria-busy");
  }
  for (const s of switches) {
    s.disabled = false;
    s.closest(".switch-row")?.classList.remove("saving");
    if (!sent.isSaved && submitter === null) s.checked = !s.checked;
  }
  const savesOnChoice = form.querySelector('input[type="radio"]') !== null && submitter === null;
  if (!sent.isSaved && savesOnChoice) form.reset();
  return sent;
}
