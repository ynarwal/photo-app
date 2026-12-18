import { addsPastedPhotos, dragAction } from "../_drop-photos";

type DropHost = {
  shutter: HTMLElement;
  hint: HTMLElement;
  addPhotos(files: File[]): void;
};

// Dropping or pasting photos anywhere on the page adds them, wherever the Add photos button would.
export function setUpDropPhotos({ shutter, hint, addPhotos }: DropHost): void {
  let startedHere = false;

  function canAdd(): boolean {
    return !shutter.hidden && document.querySelector("dialog[open]") === null;
  }

  function actionFor(e: DragEvent): "add" | "block" | "ignore" {
    return dragAction({ types: e.dataTransfer?.types ?? [], startedHere, canAdd: canAdd() });
  }

  document.addEventListener("dragstart", () => {
    startedHere = true;
  });
  document.addEventListener("dragend", () => {
    startedHere = false;
  });
  document.addEventListener("dragover", (e) => {
    const action = actionFor(e);
    hint.hidden = action !== "add";
    if (action === "ignore" || !e.dataTransfer) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = action === "add" ? "copy" : "none";
  });
  document.addEventListener("dragleave", (e) => {
    const hasLeftPage = e.relatedTarget === null;
    if (hasLeftPage) hint.hidden = true;
  });
  document.addEventListener("drop", (e) => {
    const action = actionFor(e);
    hint.hidden = true;
    if (action === "ignore") return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (action === "add" && files.length > 0) addPhotos(files);
  });
  document.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files ?? [])];
    const isInField = e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]") !== null;
    if (!addsPastedPhotos({ fileCount: files.length, isInField, canAdd: canAdd() })) return;
    e.preventDefault();
    addPhotos(files);
  });
}
