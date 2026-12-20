import { byId, find } from "../../../../client/dom/find";

type StepState = "waiting" | "working" | "done" | "failed";

export type StepRow = {
  show: (state: StepState, detail?: string) => void;
  offer: (...choices: HTMLElement[]) => void;
};

const log = byId("assistant-log");
const stepTemplate = byId("assistant-step", HTMLTemplateElement);

function append(row: Element): void {
  log.append(row);
  log.scrollTop = log.scrollHeight;
}

export function addLine(kind: "asked" | "reply" | "problem", text: string): void {
  const line = document.createElement("li");
  line.className = kind;
  line.textContent = text;
  append(line);
}

export function addStep(label: string): StepRow {
  const row = find(stepTemplate.content, ".step").cloneNode(true);
  if (!(row instanceof HTMLElement)) throw new Error("The step template isn't an element");
  find(row, ".label").textContent = label;
  append(row);
  return {
    show: (state, detail = "") => {
      row.dataset.state = state;
      find(row, ".detail").textContent = detail;
      log.scrollTop = log.scrollHeight;
    },
    offer: (...choices) => {
      find(row, ".choices").replaceChildren(...choices);
      log.scrollTop = log.scrollHeight;
    },
  };
}

export function button(label: string, className = ""): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  return element;
}

export function link(label: string, href: string): HTMLAnchorElement {
  const element = document.createElement("a");
  element.href = href;
  element.textContent = label;
  return element;
}
