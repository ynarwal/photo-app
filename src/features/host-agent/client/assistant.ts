import { readStored, writeStored } from "../../../client/_stored";
import { byId, find } from "../../../client/dom/find";
import { CONVERSATION_MAX, type AgentReply, type AgentRequest, type PlannedCall, type Step, type Turn } from "../protocol";
import { packHandoff, recentTurns, unpackHandoff } from "./_conversation";
import { formFields, readAnswer, resultText, type Outcome, type Saved } from "./_steps";
import { addLine, addStep, button, link, type StepRow } from "./dom/log";

// The server counts the whole request, so this leaves room for what goes around the turns.
const TURNS_MAX = CONVERSATION_MAX - 100;
const HANDOFF_KEY = "assistant-handoff";
const SIGNED_OUT = "You’ve been signed out. Sign in again to carry on.";
const NOT_SAVED = "It didn’t save.";
const NO_ANSWER = "The assistant didn’t answer. Try again in a moment.";

const card = byId("assistant");
const form = byId("assistant-form", HTMLFormElement);
const message = find(form, "textarea", HTMLTextAreaElement);
const ask = find(form, "button[type=submit]", HTMLButtonElement);
const examples = byId("assistant-examples");
const endpoint = card.dataset.endpoint;

// Stops the conversation and tells the host why.
class Stopped extends Error {}

let turns: Turn[] = [];
let isRunning = false;
let nextMessage: string | null = null;
let answerQuestion: ((isYes: boolean) => void) | null = null;

function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function setBusy(isBusy: boolean): void {
  ask.disabled = isBusy;
  if (isBusy) ask.setAttribute("aria-busy", "true");
  else ask.removeAttribute("aria-busy");
}

function hear(text: string): void {
  turns.push({ role: "user", text });
  addLine("asked", text);
  examples.hidden = true;
}

type Sent = { saved: Saved; body: string; path: string };

async function send(to: string, init: RequestInit): Promise<Sent> {
  const response = await fetch(to, { method: "POST", ...init }).catch(() => null);
  if (!response) return { saved: { state: "failed", reason: "The connection dropped. Try again." }, body: "", path: to };
  const path = new URL(response.url).pathname;
  const body = await response.text();
  const saved = readAnswer({ ok: response.ok, path, contentType: response.headers.get("content-type") ?? "", body });
  if (saved.state === "signed-out") throw new Stopped(SIGNED_OUT);
  return { saved, body, path };
}

async function nextReply(): Promise<AgentReply> {
  if (endpoint === undefined) throw new Error("The assistant card has no endpoint");
  const request: AgentRequest = { turns: recentTurns(turns, TURNS_MAX), today: localToday() };
  const { saved, body } = await send(endpoint, { headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
  if (saved.state === "failed") throw new Stopped(saved.reason ?? NO_ANSWER);
  return JSON.parse(body);
}

// Waits for a tap. Asking for something else meanwhile counts as "Not now".
function confirmWith(row: StepRow, question: string): Promise<boolean> {
  return new Promise((resolve) => {
    const yes = button("Yes");
    const no = button("Not now", "secondary");
    const hadFocus = card.contains(document.activeElement);
    answerQuestion = (isYes) => {
      answerQuestion = null;
      const hasFocusOnChoice = document.activeElement === yes || document.activeElement === no;
      setBusy(true);
      row.offer();
      if (hasFocusOnChoice) message.focus();
      resolve(isYes);
    };
    yes.addEventListener("click", () => answerQuestion?.(true));
    no.addEventListener("click", () => answerQuestion?.(false));
    row.show("waiting", question);
    row.offer(yes, no);
    setBusy(false);
    if (hadFocus) yes.focus();
  });
}

function showSaved(body: string): void {
  const page = new DOMParser().parseFromString(body, "text/html");
  const isHostEventPage = page.getElementById("settings-sheets") !== null;
  if (isHostEventPage) document.dispatchEvent(new CustomEvent("page-saved", { detail: page }));
}

async function save(step: Extract<Step, { kind: "save" }>): Promise<Outcome> {
  const { label } = step;
  const row = addStep(label);
  if (step.question !== null && !(await confirmWith(row, step.question))) {
    row.show("waiting", "Not done");
    return { state: "declined", label };
  }
  const fail = (reason: string): Outcome => {
    row.show("failed", reason);
    return { state: "failed", label, reason };
  };
  const fields = formFields(step.fields, step.localTime);
  if (!fields) return fail("That isn’t a real date and time.");
  row.show("working");
  const { saved, body } = await send(step.path, { body: new URLSearchParams(fields) });
  if (saved.state === "failed") return fail(saved.reason ?? NOT_SAVED);
  row.show("done");
  showSaved(body);
  return { state: "done", label };
}

function offerSheet(label: string, sheetId: string): Outcome {
  const row = addStep(label);
  if (!document.getElementById(sheetId)) {
    row.show("failed", "Not available for this event.");
    return { state: "not-here", label };
  }
  const open = button("Open", "secondary");
  open.dataset.sheet = sheetId;
  open.setAttribute("aria-label", `Open: ${label}`);
  row.show("waiting", "This one is yours to finish.");
  row.offer(open);
  return { state: "offered", label };
}

function offerPage(label: string, path: string): Outcome {
  const row = addStep(label);
  row.show("waiting");
  row.offer(link("Open the page", path));
  return { state: "offered", label };
}

type Ran = { outcome: Outcome; newEventPath: string | null };

async function create(step: Extract<Step, { kind: "create" }>): Promise<Ran> {
  const { label } = step;
  const row = addStep(label);
  row.show("working");
  const { saved, path } = await send(step.path, { body: new URLSearchParams(step.fields) });
  if (saved.state === "failed") {
    const reason = saved.reason ?? NOT_SAVED;
    row.show("failed", reason);
    return { outcome: { state: "failed", label, reason }, newEventPath: null };
  }
  row.show("done", "Opening it…");
  return { outcome: { state: "done", label }, newEventPath: path };
}

async function runStep(step: Step): Promise<Ran> {
  switch (step.kind) {
    case "save":
      return { outcome: await save(step), newEventPath: null };
    case "create":
      return create(step);
    case "sheet":
      return { outcome: offerSheet(step.label, step.sheetId), newEventPath: null };
    case "page":
      return { outcome: offerPage(step.label, step.path), newEventPath: null };
  }
}

// Runs a reply's calls in order and answers every one. Returns the new event's page when one was created.
async function runCalls(planned: PlannedCall[]): Promise<string | null> {
  let newEventPath: string | null = null;
  for (const call of planned) {
    if ("problem" in call) {
      turns.push({ role: "result", callId: call.callId, text: call.problem });
      continue;
    }
    const outcomes: Outcome[] = [];
    for (const step of call.steps) {
      const isOvertaken = nextMessage !== null || newEventPath !== null;
      if (isOvertaken) {
        outcomes.push({ state: "not-run", label: step.label });
        continue;
      }
      const ran = await runStep(step);
      outcomes.push(ran.outcome);
      newEventPath = ran.newEventPath;
    }
    turns.push({ role: "result", callId: call.callId, text: resultText(outcomes) });
  }
  return newEventPath;
}

function takeNextMessage(): boolean {
  if (nextMessage === null) return false;
  hear(nextMessage);
  nextMessage = null;
  return true;
}

async function converse(): Promise<void> {
  let isWaitingForModel = true;
  while (isWaitingForModel) {
    const reply = await nextReply();
    turns.push(reply.turn);
    if (reply.turn.text) addLine("reply", reply.turn.text);
    const newEventPath = await runCalls(reply.planned);
    if (newEventPath !== null) {
      writeStored(() => sessionStorage, HANDOFF_KEY, packHandoff(newEventPath, turns));
      location.assign(newEventPath);
      return;
    }
    isWaitingForModel = takeNextMessage() || reply.planned.length > 0;
  }
}

// When the model never answered, the host's words go back in the box to send again.
function takeBackUnanswered(): void {
  const last = turns.at(-1);
  if (last?.role !== "user") return;
  turns.pop();
  if (message.value === "") message.value = last.text;
}

async function run(): Promise<void> {
  isRunning = true;
  setBusy(true);
  try {
    await converse();
  } catch (error) {
    takeBackUnanswered();
    addLine("problem", error instanceof Stopped ? error.message : NO_ANSWER);
    if (!(error instanceof Stopped)) console.error(error);
  }
  isRunning = false;
  setBusy(false);
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = message.value.trim();
  const isBusy = isRunning && answerQuestion === null;
  if (text === "" || isBusy) return;
  message.value = "";
  if (answerQuestion) {
    nextMessage = text;
    answerQuestion(false);
    return;
  }
  hear(text);
  void run();
});

message.addEventListener("keydown", (e) => {
  const isSend = e.key === "Enter" && !e.shiftKey && !e.isComposing;
  if (!isSend) return;
  e.preventDefault();
  form.requestSubmit();
});

examples.addEventListener("click", (e) => {
  if (!(e.target instanceof HTMLButtonElement)) return;
  message.value = (e.target.textContent ?? "").trim();
  message.focus();
});

card.hidden = false;

const carriedOn = unpackHandoff(readStored(() => sessionStorage, HANDOFF_KEY), location.pathname);
writeStored(() => sessionStorage, HANDOFF_KEY, "");
if (carriedOn) {
  turns = carriedOn;
  examples.hidden = true;
  for (const turn of turns) if (turn.role === "user") addLine("asked", turn.text);
  void run();
}
