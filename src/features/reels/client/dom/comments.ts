import { find } from "../../../../client/dom/find";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { commentInitials, recentTime } from "../../../../core/comment-format";
import { parseComment, parseComments, type Comment } from "../_answers";
import { countText } from "../_reel-words";
import type { Reel } from "../_reel-list";

type CommentsHost = { commentsUrl(id: string): string; current(): Reel | null; onCount(id: string, count: number): void };

export function setUpComments({ commentsUrl, current, onCount }: CommentsHost): void {
  const openButton = document.getElementById("reels-comment");
  const sheet = document.getElementById("reels-comments-sheet");
  if (!openButton || !(sheet instanceof HTMLDialogElement)) return;
  const rows = find(sheet, "#reels-comments");
  const countLabel = find(sheet, "#reels-comments-count");
  const input = find(sheet, "#reels-comment-input", HTMLInputElement);
  const form = find(sheet, "#reels-comment-form", HTMLFormElement);
  const postButton = find(form, "button", HTMLButtonElement);
  const host = () => window.viewerHost;
  let shownId = "";

  function count(): void {
    countLabel.textContent = countText(rows.children.length);
    onCount(shownId, rows.children.length);
  }

  function rowFor(id: string, comment: Comment): HTMLElement {
    const row = document.createElement("div");
    row.className = "comment";
    row.dataset.comment = String(comment.id);
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = commentInitials(comment.name);
    const by = document.createElement("span");
    by.className = "by";
    by.textContent = comment.name;
    const text = document.createElement("p");
    text.append(by, comment.body);
    const when = document.createElement("time");
    when.dateTime = new Date(comment.at).toISOString();
    when.textContent = recentTime(comment.at, Date.now());
    row.append(avatar, text, when);
    if (host().isHost) row.append(deleteButton(id, comment, row));
    return row;
  }

  function deleteButton(id: string, comment: Comment, row: HTMLElement): HTMLElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = "Delete";
    button.setAttribute("aria-label", `Delete comment by ${comment.name}`);
    button.addEventListener("click", async () => {
      const res = await whileBusy(button, () => fetch(`${commentsUrl(id)}/${comment.id}/delete`, { method: "POST" }).catch(() => null));
      if (!res?.ok) {
        refocusAfterBusy(button);
        host().showError("Couldn’t delete the comment.");
        return;
      }
      host().hideToast("Couldn’t delete the comment.");
      row.remove();
      if (shownId === id) count();
      input.focus();
    });
    return button;
  }

  async function load(id: string): Promise<void> {
    const answer: unknown = await fetch(commentsUrl(id)).then((res) => (res.ok ? res.json() : null), () => null).catch(() => null);
    const comments = parseComments(answer);
    if (shownId !== id) return;
    if (!comments) {
      host().showError("Couldn’t load the comments.");
      return;
    }
    host().hideToast("Couldn’t load the comments.");
    // A comment posted while the list was loading may not be in it.
    const loadedIds = new Set(comments.map((comment) => String(comment.id)));
    const postedSince = [...rows.children].filter((row) => row instanceof HTMLElement && !loadedIds.has(row.dataset.comment ?? ""));
    rows.replaceChildren(...comments.map((comment) => rowFor(id, comment)), ...postedSince);
    count();
  }

  openButton.addEventListener("click", () => {
    const reel = current();
    if (!reel) return;
    shownId = reel.id;
    rows.replaceChildren();
    countLabel.textContent = countText(reel.comments);
    sheet.showModal();
    void load(reel.id);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!host().guest()) {
      host().askName("What’s your name?", () => form.requestSubmit());
      return;
    }
    if (postButton.disabled) return;
    const id = shownId;
    const body = JSON.stringify({ body: input.value });
    const res = await whileBusy(postButton, () => fetch(commentsUrl(id), { method: "POST", headers: { "content-type": "application/json" }, body }).catch(() => null));
    const posted = res?.ok ? parseComment(await res.json()) : null;
    if (!posted) {
      host().showError("Couldn’t post the comment.");
      return;
    }
    host().hideToast("Couldn’t post the comment.");
    input.value = "";
    if (shownId !== id) return;
    rows.append(rowFor(id, posted));
    count();
    rows.lastElementChild?.scrollIntoView({ block: "nearest" });
  });
}
