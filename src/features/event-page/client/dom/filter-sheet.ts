import { byId, find } from "../../../../client/dom/find";
import { changedChoices, type View } from "../_filter-choice";
import { checkViewInputs } from "./grid-view";

type FilterSheetHost = {
  shown(): View;
  setView(changes: Partial<View>): Promise<void>;
};

export function setUpFilterSheet({ shown, setView }: FilterSheetHost): void {
  const sheet = byId("filter-sheet", HTMLDialogElement);
  const form = find(sheet, "#view", HTMLFormElement);
  const chosen = (name: string) => form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? null;

  byId("filter-btn").addEventListener("click", () => {
    const { sort, by } = shown();
    checkViewInputs(sort, by);
    sheet.showModal();
    form.querySelector<HTMLInputElement>("input:checked")?.focus({ preventScroll: true });
  });
  byId("filter-close").addEventListener("click", () => sheet.close());

  // An arrow key moves the choice one step at a time, so the sheet stays open until the guest is done.
  let isArrowKeyDown = false;
  form.addEventListener("keydown", (e) => {
    isArrowKeyDown = e.key.startsWith("Arrow");
    if (e.key !== "Enter") return;
    e.preventDefault();
    sheet.close();
  });
  form.addEventListener("keyup", () => {
    isArrowKeyDown = false;
  });
  form.addEventListener("change", () => {
    if (!isArrowKeyDown) sheet.close();
  });
  sheet.addEventListener("close", () => {
    const changes = changedChoices(shown(), { sort: chosen("sort"), by: chosen("by") });
    if (changes) void setView(changes);
  });
}
