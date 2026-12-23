import { describe, expect, it, vi } from "vitest";
import { answerAsk, savedAnswer } from "../src/features/demo/client/_sample-answers";
import { createSampleEvent, type NewPhoto } from "../src/features/demo/client/_sample-event";
import type { SampleAsk } from "../src/features/demo/client/_sample-request";

const PHOTO: NewPhoto = { album: "2", addedAt: 1, width: 30, height: 20, hash: "abc", original: new Blob(["pixels"], { type: "image/jpeg" }), addresses: { thumb: "blob:t", display: "blob:d", original: "blob:o" } };

function samplePage() {
  const event = createSampleEvent({ eventName: "Trip", guest: "You", commentMax: 20 });
  event.learn("sample", { likes: 1, comments: 1 });
  const own = event.add(PHOTO);
  const forget = vi.fn();
  const askServer = vi.fn(async () => Response.json({ names: ["Leo"], comments: [{ id: 1, guest_name: "Leo", body: "Nice" }] }));
  const page = { event, forget, grid: (served: string) => `${served}+own`, tiles: (photos: { id: string }[]) => photos.map((photo) => photo.id).join() };
  const answer = (ask: SampleAsk, sent: unknown = null) => answerAsk({ ask, sent, askServer }, page);
  return { event, own, forget, askServer, answer };
}

describe("what the sample's page answers itself", () => {
  it("answers everything that carries something of the visitor's without asking the server", async () => {
    const { own, askServer, answer } = samplePage();
    const asks: [SampleAsk, unknown][] = [
      [{ kind: "known-photo" }, { hash: "abc" }],
      [{ kind: "add-photo" }, null],
      [{ kind: "upload-failed" }, null],
      [{ kind: "new-photos", after: own.id }, null],
      [{ kind: "tiles", ids: [own.id] }, null],
      [{ kind: "photo-file", id: own.id }, null],
      [{ kind: "photo-file", id: "gone" }, null],
      [{ kind: "likers", id: own.id }, null],
      [{ kind: "comments", id: own.id }, null],
      [{ kind: "like", id: "sample", isLiked: true }, null],
      [{ kind: "add-comment", id: "sample" }, { body: "Secret" }],
      [{ kind: "report", id: "sample" }, null],
      [{ kind: "refused" }, { email: "a@example.com" }],
      [{ kind: "delete-photo", id: "sample" }, null],
      [{ kind: "delete-photos" }, { ids: [own.id] }],
    ];
    for (const [ask, sent] of asks) await answer(ask, sent);
    expect(askServer).not.toHaveBeenCalled();
  });

  it("adds the visitor's photos to the server's tiles, and passes on the server's own refusal", async () => {
    const { answer, askServer, own } = samplePage();
    askServer.mockResolvedValueOnce(new Response("tiles"));
    expect(await (await answer({ kind: "grid" })).text()).toBe("tiles+own");
    askServer.mockResolvedValueOnce(new Response("no", { status: 500 }));
    expect((await answer({ kind: "grid" })).status).toBe(500);
    expect(await (await answer({ kind: "tiles", ids: ["gone", own.id] })).text()).toBe(own.id);
  });

  it("recognises a file the visitor already added", async () => {
    const { answer, own } = samplePage();
    expect(await (await answer({ kind: "known-photo" }, { hash: "abc" })).json()).toEqual({ known: true, id: own.id, pending: false, saveName: own.saveName, album: "2" });
    for (const sent of [{ hash: "other" }, { hash: 5 }, null]) expect(await (await answer({ kind: "known-photo" }, sent)).json()).toEqual({ known: false });
    expect(savedAnswer(own)).toEqual({ id: own.id, pending: false, saveName: own.saveName, album: "2" });
  });

  it("gives the visitor's own photo back whole, and asks the server for a sample photo", async () => {
    const { answer, askServer, own } = samplePage();
    const file = await answer({ kind: "photo-file", id: own.id });
    expect(file.headers.get("content-type")).toBe("image/jpeg");
    expect(await file.text()).toBe("pixels");
    await answer({ kind: "photo-file", id: "sample" });
    expect(askServer).toHaveBeenCalledTimes(1);
    expect((await answer({ kind: "photo-file", id: "gone" })).status).toBe(404);
  });

  it("counts a like and lists who liked, on a sample photo and on the visitor's", async () => {
    const { answer, own } = samplePage();
    expect(await (await answer({ kind: "like", id: "sample", isLiked: true })).json()).toEqual({ liked: true, count: 2 });
    expect(await (await answer({ kind: "likers", id: "sample" })).json()).toEqual({ names: ["Leo", "You"] });
    expect(await (await answer({ kind: "like", id: "sample", isLiked: false })).json()).toEqual({ liked: false, count: 1 });
    expect(await (await answer({ kind: "likers", id: own.id })).json()).toEqual({ names: [] });
    expect((await answer({ kind: "like", id: "gone", isLiked: true })).status).toBe(404);
  });

  it("keeps a comment and lists it after the sample's, and says so when it can't", async () => {
    const { answer, askServer, own } = samplePage();
    const posted = await answer({ kind: "add-comment", id: "sample" }, { body: " Lovely " });
    expect(posted.status).toBe(201);
    expect(await posted.json()).toMatchObject({ guest_name: "You", body: "Lovely" });
    const listed: { comments: { body: string }[] } = await (await answer({ kind: "comments", id: "sample" })).json();
    expect(listed.comments.map((comment) => comment.body)).toEqual(["Nice", "Lovely"]);
    expect(await (await answer({ kind: "comments", id: own.id })).json()).toEqual({ comments: [] });
    for (const sent of [{ body: "x".repeat(21) }, { body: " " }, { body: 5 }, null]) expect((await answer({ kind: "add-comment", id: "sample" }, sent)).status).toBe(400);
    askServer.mockResolvedValueOnce(new Response("no", { status: 503 }));
    expect((await answer({ kind: "comments", id: "sample" })).status).toBe(503);
  });

  it("deletes only the visitor's photos and lets go of their files", async () => {
    const { answer, forget, own, event } = samplePage();
    expect((await answer({ kind: "delete-photo", id: "sample" })).status).toBe(404);
    expect((await answer({ kind: "delete-photo", id: own.id })).status).toBe(204);
    expect(forget).toHaveBeenLastCalledWith([own]);
    const again = event.add(PHOTO);
    expect(await (await answer({ kind: "delete-photos" }, { ids: ["sample", again.id, 7] })).json()).toEqual({ deleted: [again.id] });
    expect(forget).toHaveBeenLastCalledWith([again]);
    expect(await (await answer({ kind: "delete-photos" }, { ids: "all" })).json()).toEqual({ deleted: [] });
  });

  it("takes a report, says there are no new photos, and refuses the rest", async () => {
    const { answer } = samplePage();
    expect((await answer({ kind: "report", id: "sample" })).status).toBe(204);
    expect((await answer({ kind: "report", id: "gone" })).status).toBe(404);
    expect((await answer({ kind: "upload-failed" })).status).toBe(204);
    expect(await (await answer({ kind: "new-photos", after: "x" })).json()).toEqual({ photos: [], after: "x" });
    expect((await answer({ kind: "refused" })).status).toBe(404);
    expect((await answer({ kind: "from-server" })).status).toBe(200);
  });
});
