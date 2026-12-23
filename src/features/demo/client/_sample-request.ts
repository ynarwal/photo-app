// What a request from the sample event's page asks for. The sample answers all of these itself, in the page.
export type SampleAsk =
  | { kind: "grid" }
  | { kind: "tiles"; ids: string[] }
  | { kind: "new-photos"; after: string }
  | { kind: "known-photo" }
  | { kind: "add-photo" }
  | { kind: "upload-failed" }
  | { kind: "delete-photos" }
  | { kind: "delete-photo"; id: string }
  | { kind: "photo-file"; id: string }
  | { kind: "likers"; id: string }
  | { kind: "like"; id: string; isLiked: boolean }
  | { kind: "comments"; id: string }
  | { kind: "add-comment"; id: string }
  | { kind: "report"; id: string }
  | { kind: "from-server" }
  | { kind: "refused" };

const PHOTO_PATH = /^\/photos\/([0-9a-f-]{36})\/([a-z]+)$/;

function askAboutPhoto(method: string, id: string, action: string): SampleAsk {
  switch (`${method} ${action}`) {
    case "GET thumb":
    case "GET display":
    case "GET original":
      return { kind: "photo-file", id };
    case "GET like":
      return { kind: "likers", id };
    case "POST like":
      return { kind: "like", id, isLiked: true };
    case "DELETE like":
      return { kind: "like", id, isLiked: false };
    case "GET comments":
      return { kind: "comments", id };
    case "POST comments":
      return { kind: "add-comment", id };
    case "POST report":
      return { kind: "report", id };
    case "POST delete":
      return { kind: "delete-photo", id };
    default:
      return { kind: "refused" };
  }
}

// Anything about an event that isn't known here is refused, never sent. Signing in isn't about one, so it goes through.
export function sampleAsk(method: string, url: URL, token: string): SampleAsk {
  const isAboutEvent = url.pathname === "/demo" || url.pathname.startsWith("/e/");
  if (!isAboutEvent) return { kind: "from-server" };
  const ids = url.searchParams.get("ids");
  const isGet = method === "GET";
  if (url.pathname === "/demo") {
    if (!isGet) return { kind: "refused" };
    return ids === null ? { kind: "grid" } : { kind: "tiles", ids: ids.split(",") };
  }
  const base = `/e/${token}`;
  if (!url.pathname.startsWith(`${base}/`)) return { kind: "refused" };
  const path = url.pathname.slice(base.length);
  const photo = PHOTO_PATH.exec(path);
  if (photo?.[1] && photo[2]) return askAboutPhoto(method, photo[1], photo[2]);
  switch (`${method} ${path}`) {
    case "GET /slideshow/photos":
      return { kind: "new-photos", after: url.searchParams.get("after") ?? "" };
    case "POST /photos/known":
      return { kind: "known-photo" };
    case "POST /photos":
      return { kind: "add-photo" };
    case "POST /photos/delete":
      return { kind: "delete-photos" };
    case "POST /upload-failed":
      return { kind: "upload-failed" };
    default:
      return { kind: "refused" };
  }
}
