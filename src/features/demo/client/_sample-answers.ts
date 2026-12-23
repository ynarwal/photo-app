// Answers the sample page's requests the way the server answers a real event's, from what the visitor's page remembers.
import type { Comment, OwnPhoto, SampleEvent } from "./_sample-event";
import type { SampleAsk } from "./_sample-request";

type Asked = {
  ask: SampleAsk;
  // The JSON the page sent, or null.
  sent: unknown;
  // Asks the server, only ever with a GET that says nothing about the visitor.
  askServer(): Promise<Response>;
};
type Page = {
  event: SampleEvent;
  // The server's tiles for a view, with the visitor's photos, likes and comments added.
  grid(served: string): string;
  tiles(photos: OwnPhoto[]): string;
  forget(photos: OwnPhoto[]): void;
};

const done = () => new Response(null, { status: 204 });
const notFound = () => new Response("Not found", { status: 404 });
const html = (text: string) => new Response(text, { headers: { "content-type": "text/html; charset=utf-8" } });

export function sentJson(body: unknown): unknown {
  if (typeof body !== "string") return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function field(sent: unknown, name: string): unknown {
  return typeof sent === "object" && sent !== null ? Reflect.get(sent, name) : undefined;
}

function textField(sent: unknown, name: string): string {
  const value = field(sent, name);
  return typeof value === "string" ? value : "";
}

function idsIn(sent: unknown): string[] {
  const ids = field(sent, "ids");
  return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
}

export function savedAnswer(photo: OwnPhoto) {
  return { id: photo.id, pending: false, saveName: photo.saveName, album: photo.album };
}

export async function answerAsk({ ask, sent, askServer }: Asked, { event, grid, tiles, forget }: Page): Promise<Response> {
  const own = "id" in ask ? event.photo(ask.id) : undefined;

  async function withServerList<T>(key: string, add: (list: T[]) => T[]): Promise<Response> {
    if (own) return Response.json({ [key]: add([]) });
    const response = await askServer();
    if (!response.ok) return response;
    const answer: Record<string, T[]> = await response.json();
    return Response.json({ [key]: add(answer[key] ?? []) });
  }

  switch (ask.kind) {
    case "from-server":
      return askServer();
    case "grid": {
      const response = await askServer();
      return response.ok ? html(grid(await response.text())) : response;
    }
    case "tiles":
      return html(tiles(ask.ids.flatMap((id) => event.photo(id) ?? [])));
    case "new-photos":
      return Response.json({ photos: [], after: ask.after });
    case "photo-file":
      if (own) return new Response(own.original);
      return event.isKnown(ask.id) ? askServer() : notFound();
    case "known-photo": {
      const known = event.withHash(textField(sent, "hash"));
      return Response.json(known ? { known: true, ...savedAnswer(known) } : { known: false });
    }
    case "likers":
      return withServerList<string>("names", (others) => event.likers(ask.id, others));
    case "like": {
      const count = event.setLiked(ask.id, ask.isLiked);
      return count === null ? notFound() : Response.json({ liked: ask.isLiked, count });
    }
    case "comments":
      return withServerList<Comment>("comments", (others) => event.commentsOn(ask.id, others));
    case "add-comment": {
      const posted = event.comment(ask.id, textField(sent, "body"), Date.now());
      return posted ? Response.json(posted, { status: 201 }) : new Response("The comment is empty or too long.", { status: 400 });
    }
    case "delete-photo": {
      const removed = event.remove([ask.id]);
      forget(removed);
      return removed.length > 0 ? done() : notFound();
    }
    case "delete-photos": {
      const removed = event.remove(idsIn(sent));
      forget(removed);
      return Response.json({ deleted: removed.map((photo) => photo.id) });
    }
    case "report":
      return event.isKnown(ask.id) ? done() : notFound();
    case "upload-failed":
      return done();
    case "add-photo":
    case "refused":
      return notFound();
  }
}
