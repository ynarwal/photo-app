// How the albums view asks the guest page's grid for photos: one script asks, the other answers whether the photos are showing.
export type GridView = { changes: Record<string, string>; album: string };
type Request = { view: GridView; answer(isShown: boolean): void };

declare global {
  interface DocumentEventMap {
    "show-view": CustomEvent<Request>;
  }
}

export function askGridFor(view: GridView): Promise<boolean> {
  return new Promise((answer) => document.dispatchEvent(new CustomEvent("show-view", { detail: { view, answer } })));
}

export function answerGridRequests(show: (view: GridView) => Promise<boolean>): void {
  document.addEventListener("show-view", ({ detail }) => show(detail.view).then(detail.answer));
}
