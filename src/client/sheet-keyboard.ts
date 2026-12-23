import { sheetRoom } from "./_sheet-keyboard";

const root = document.documentElement.style;

function fitSheetsAboveKeyboard(visible: VisualViewport) {
  // Safari's innerHeight shrinks as the page slides up behind the keyboard, but the page's own height doesn't.
  const layoutHeight = Math.max(document.documentElement.clientHeight, window.innerHeight);
  const room = sheetRoom(layoutHeight, visible);
  if (!room) {
    root.removeProperty("--keyboard");
    root.removeProperty("--visible-height");
    return;
  }
  root.setProperty("--keyboard", `${room.keyboard}px`);
  root.setProperty("--visible-height", `${room.visibleHeight}px`);
}

function keepFocusedFieldInView() {
  const focused = document.activeElement;
  if (focused?.closest("dialog.sheet[open]")) focused.scrollIntoView({ block: "nearest" });
}

const visible = window.visualViewport;
if (visible) {
  visible.addEventListener("resize", () => {
    fitSheetsAboveKeyboard(visible);
    keepFocusedFieldInView();
  });
  visible.addEventListener("scroll", () => fitSheetsAboveKeyboard(visible));
}
