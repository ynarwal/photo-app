import { byId } from "../../../../client/dom/find";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { parseLike } from "../_answers";
import { deleteQuestion } from "../_reel-words";
import type { Reel } from "../_reel-list";

type Changes = Partial<Pick<Reel, "likes" | "liked" | "reported">>;
type ActionsHost = { photoUrl(id: string): string; current(): Reel | null; onChange(id: string, changes: Changes): void; onDeleted(id: string): void };

export function setUpActions({ photoUrl, current, onChange, onDeleted }: ActionsHost): void {
  const host = () => window.viewerHost;
  const savingLikes = new Set<string>();

  async function toggleLike(): Promise<void> {
    const reel = current();
    if (!reel || savingLikes.has(reel.id)) return;
    if (!host().guest()) {
      host().askName("What’s your name?", () => void toggleLike());
      return;
    }
    const { id, liked, likes } = reel;
    savingLikes.add(id);
    onChange(id, { liked: !liked, likes: Math.max(0, likes + (liked ? -1 : 1)) });
    const answer: unknown = await fetch(`${photoUrl(id)}/like`, { method: liked ? "DELETE" : "POST" }).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    savingLikes.delete(id);
    onChange(id, parseLike(answer) ?? { liked, likes });
  }
  document.getElementById("reels-like")?.addEventListener("click", () => void toggleLike());

  document.getElementById("reels-report")?.addEventListener("click", async (event) => {
    const reel = current();
    const button = event.currentTarget;
    if (!reel || !(button instanceof HTMLButtonElement)) return;
    const res = await whileBusy(button, () => fetch(`${photoUrl(reel.id)}/report`, { method: "POST" }).catch(() => null));
    if (!res?.ok) {
      host().showError("Couldn’t report the video.");
      return;
    }
    onChange(reel.id, { reported: true });
    host().showToast("Reported. The host will take a look.");
  });

  const sheet = byId("reels-delete-sheet", HTMLDialogElement);
  let deletingId = "";
  byId("reels-delete").addEventListener("click", () => {
    const reel = current();
    if (!reel) return;
    deletingId = reel.id;
    byId("reels-delete-title").textContent = deleteQuestion(host().isHost);
    sheet.showModal();
  });
  const confirm = byId("reels-delete-confirm", HTMLButtonElement);
  confirm.addEventListener("click", async () => {
    const id = deletingId;
    const res = await whileBusy(confirm, () => fetch(`${photoUrl(id)}/delete`, { method: "POST" }).catch(() => null));
    if (!res?.ok) {
      refocusAfterBusy(confirm);
      host().showError("Couldn’t delete the video.");
      return;
    }
    host().hideToast("Couldn’t delete the video.");
    sheet.close();
    onDeleted(id);
  });
}
