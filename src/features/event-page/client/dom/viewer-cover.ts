import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";

type CoverHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
};

export function setUpCover({ host, photoUrl, current }: CoverHost): void {
  const button = document.getElementById("use-as-cover");
  if (!(button instanceof HTMLButtonElement)) return;
  button.addEventListener("click", async () => {
    const id = current()?.dataset.id;
    if (id === undefined) return;
    const res = await whileBusy(button, () => fetch(`${photoUrl(id)}/cover`, { method: "POST" }).catch(() => null));
    refocusAfterBusy(button);
    host.showToast(res?.ok ? "Cover photo set" : "Couldn’t set the cover photo.");
  });
}
