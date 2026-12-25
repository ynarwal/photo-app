import { byId, closest, find } from "../../../../client/dom/find";
import { commentInitials, keyboardOffset, recentTime } from "../../../../core/comment-format";
import { refocusAfterBusy } from "../../../../client/dom/busy";
import { setUpCommentDelete } from "./viewer-comment-delete";
import { commentAuthor, postFailureMessage, saysLoadFailed, withoutComment, withPosted } from "../_comment-list";

type Comment = { id: number | string; guest_name: string; body: string; created_at?: number; by_host?: boolean };

type CommentsHost = {
  host: Window["viewerHost"];
  photoUrl(id: string): string;
  current(): HTMLElement | undefined;
  viewer: HTMLDialogElement;
  wide: MediaQueryList;
};

const SWIPE_DISTANCE = 50;
const COMMENT_COUNT_WARNING = 50;
const SPRING_MS = 200;
const CANT_LOAD = "Couldn’t load the comments.";
const CANT_POST = "Couldn’t post the comment.";

function figureOf(button: HTMLElement): HTMLElement {
  return closest(button, "figure");
}

const COMMENTS_OFF = { showCommentCount: () => {}, loadComments: async () => {}, commentsOpen: () => false, closeComments: () => {}, dropComment: () => {} };

function announce(words: string): void {
  byId("photo-announce").textContent = words;
}

export function setUpComments({ host, photoUrl, current, viewer, wide }: CommentsHost) {
  if (!document.getElementById("comments-panel")) return COMMENTS_OFF;
  const commentsPanel = byId("comments-panel");
  const commentsScrim = byId("comments-scrim");
  const commentsBtn = byId("comments-btn");
  const commentsBox = byId("comments");
  const commentInput = byId("comment-input", HTMLInputElement);

  const askToDelete = setUpCommentDelete(host);
  const commentCache = new Map<string, Comment[]>();
  const postedBeforeLoad = new Map<string, Comment[]>();
  document.addEventListener("comments-changed", () => {
    commentCache.clear();
    postedBeforeLoad.clear();
  });
  const commentsUrl = (id: string) => `${photoUrl(id)}/comments`;

  function showCommentCount(n: number) {
    byId("comment-count").textContent = String(n);
    byId("comments-btn-count").textContent = String(n);
    commentsBtn.setAttribute("aria-label", `Comments, ${n}`);
  }

  function setCommentCount(n: number) {
    figureOf(current()!).dataset.comments = String(n);
    showCommentCount(n);
  }

  async function fetchComments(id: string): Promise<Comment[] | null> {
    try {
      const res = await fetch(commentsUrl(id));
      if (!res.ok) return null;
      return ((await res.json()) as { comments: Comment[] }).comments;
    } catch {
      return null;
    }
  }

  let hasSaidLoadFailed = false;
  function sayLoadFailed(isAskedFor: boolean) {
    if (saysLoadFailed({ isAskedFor, hasSaidSo: hasSaidLoadFailed })) host.showError(CANT_LOAD);
    hasSaidLoadFailed = true;
  }

  async function loadComments(isAskedFor = false) {
    const id = current()!.dataset.id!;
    if (!commentCache.has(id)) {
      const loaded = await fetchComments(id);
      if (!loaded) {
        const isStillShown = viewer.open && current()?.dataset.id === id;
        if (isStillShown) sayLoadFailed(isAskedFor);
        return;
      }
      hasSaidLoadFailed = false;
      host.hideToast(CANT_LOAD);
      if (!commentCache.has(id)) commentCache.set(id, withPosted(loaded, postedBeforeLoad.get(id) ?? []));
    }
    if (current()!.dataset.id !== id) return;
    const comments = commentCache.get(id)!;
    commentsBox.replaceChildren(...comments.map((c) => commentRow(id, c)));
    setCommentCount(comments.length);
  }

  function commentRow(photoId: string, c: Comment): HTMLElement {
    const row = document.createElement("div");
    row.className = "comment";
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = commentInitials(c.guest_name);
    const text = document.createElement("p");
    const by = document.createElement("span");
    by.className = "by";
    const author = commentAuthor(c);
    by.textContent = author.name;
    if (author.hasHostTag) {
      by.classList.toggle("tag-only", author.name === "");
      const tag = document.createElement("span");
      tag.className = "host-tag";
      tag.textContent = "Host";
      by.append(tag);
    }
    text.append(by, document.createTextNode(c.body));
    row.append(avatar, text);
    if (c.created_at) {
      const when = document.createElement("time");
      when.dateTime = new Date(c.created_at).toISOString();
      when.textContent = recentTime(c.created_at, Date.now());
      row.append(when);
    }
    if (host.isHost) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "secondary";
      del.textContent = "Delete";
      del.setAttribute("aria-label", "Delete comment");
      const onDeleted = () => {
        const neighbour = row.nextElementSibling ?? row.previousElementSibling;
        row.remove();
        const lastStop = wide.matches ? commentInput : byId("comments-close");
        refocusAfterBusy(neighbour?.querySelector("button") ?? lastStop);
        announce("Comment deleted");
        postedBeforeLoad.set(photoId, withoutComment(postedBeforeLoad.get(photoId) ?? [], c.id));
        const loaded = commentCache.get(photoId);
        const left = loaded && withoutComment(loaded, c.id);
        if (left) commentCache.set(photoId, left);
        if (current()?.dataset.id === photoId) setCommentCount(left?.length ?? commentsBox.children.length);
      };
      del.addEventListener("click", () => askToDelete(del, { url: `${commentsUrl(photoId)}/${c.id}/delete`, onDeleted }));
      row.append(del);
    }
    return row;
  }

  function commentsOpen(): boolean {
    return commentsPanel.classList.contains("open");
  }

  function openComments() {
    commentsPanel.classList.add("open");
    commentsScrim.hidden = false;
    loadComments(true);
    commentInput.focus();
  }

  function closeComments() {
    if (!commentsOpen()) return;
    commentsPanel.classList.remove("open");
    commentsPanel.style.bottom = "";
    commentsScrim.hidden = true;
    commentsBtn.focus();
  }

  function placeCommentsAboveKeyboard() {
    const vv = window.visualViewport;
    const offset = vv && !wide.matches ? keyboardOffset(window.innerHeight, vv) : 0;
    commentsPanel.style.bottom = offset ? `${offset}px` : "";
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", placeCommentsAboveKeyboard);
    window.visualViewport.addEventListener("scroll", placeCommentsAboveKeyboard);
  }

  commentsBtn.addEventListener("click", openComments);
  commentsScrim.addEventListener("click", closeComments);
  byId("comments-close").addEventListener("click", closeComments);

  let commentsStartY: number | null = null;
  function endCommentsDrag(e: PointerEvent) {
    if (commentsStartY === null) return;
    const dy = e.clientY - commentsStartY;
    commentsStartY = null;
    if (e.type === "pointerup" && dy > SWIPE_DISTANCE) {
      commentsPanel.style.transform = "";
      closeComments();
      return;
    }
    commentsPanel.classList.add("springing");
    commentsPanel.style.transform = "";
    setTimeout(() => commentsPanel.classList.remove("springing"), SPRING_MS);
  }
  commentsPanel.addEventListener("pointerdown", (e) => {
    if (wide.matches) return;
    commentsPanel.classList.remove("springing");
    commentsStartY = e.clientY;
  });
  // On window, so a mouse drag that leaves the panel still moves and ends it.
  window.addEventListener("pointermove", (e) => {
    if (commentsStartY === null) return;
    const dy = e.clientY - commentsStartY;
    commentsPanel.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
  });
  window.addEventListener("pointerup", endCommentsDrag);
  window.addEventListener("pointercancel", endCommentsDrag);
  // A message sits outside the panel, so its close button is the last stop while one shows.
  viewer.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || wide.matches || !commentsPanel.classList.contains("open")) return;
    const stops = [...commentsPanel.querySelectorAll<HTMLElement>("input, button"), byId("toast-dismiss")].filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null);
    const at = stops.findIndex((el) => el === document.activeElement);
    if (at === -1) return;
    e.preventDefault();
    const step = e.shiftKey ? -1 : 1;
    stops[(at + step + stops.length) % stops.length]!.focus();
  });
  wide.addEventListener("change", () => {
    if (!wide.matches) return;
    commentsPanel.classList.remove("open");
    commentsScrim.hidden = true;
    if (current() && viewer.open) loadComments();
  });

  function updateCommentCount() {
    const length = commentInput.value.length;
    const count = byId("comment-chars");
    count.hidden = length < commentInput.maxLength - COMMENT_COUNT_WARNING;
    count.textContent = `${length} / ${commentInput.maxLength}`;
  }
  commentInput.addEventListener("input", updateCommentCount);

  const commentForm = byId("comment-form", HTMLFormElement);
  let postError = CANT_POST;
  commentForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!host.guest()) {
      host.askName("What’s your name?", () => commentForm.requestSubmit());
      return;
    }
    const id = current()!.dataset.id!;
    const button = find(commentForm, "button", HTMLButtonElement);
    if (button.disabled) return;
    const idleLabel = button.textContent;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Posting…";
    let res: Response | null = null;
    try {
      res = await fetch(commentsUrl(id), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: commentInput.value }) });
    } catch {
      res = null;
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.textContent = idleLabel;
      refocusAfterBusy(button);
    }
    if (!res || !res.ok) {
      const serverText = res ? await res.text().catch(() => "") : "";
      postError = postFailureMessage(res?.status ?? null, serverText, CANT_POST);
      host.showError(postError);
      return;
    }
    host.hideToast(postError);
    commentInput.value = "";
    updateCommentCount();
    const posted = (await res.json()) as Comment;
    const loaded = commentCache.get(id);
    if (loaded) loaded.push(posted);
    else postedBeforeLoad.set(id, [...(postedBeforeLoad.get(id) ?? []), posted]);
    if (current()!.dataset.id === id) {
      commentsBox.append(commentRow(id, posted));
      setCommentCount(commentsBox.children.length);
      announce(`Comment posted: ${posted.body}`);
    }
  });

  // Words written about a photo or video that is gone must not be posted on the next one.
  function dropComment() {
    closeComments();
    commentInput.value = "";
    updateCommentCount();
  }

  return { showCommentCount, loadComments, commentsOpen, closeComments, dropComment };
}
