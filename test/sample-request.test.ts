import { describe, expect, it } from "vitest";
import { sampleAsk } from "../src/features/demo/client/_sample-request";

const ID = "00000000-0000-4000-8000-000000000001";
const ask = (method: string, path: string, token = "demo") => sampleAsk(method, new URL(path, "https://example.com"), token);

describe("what a request from the sample's page asks for", () => {
  it.each([
    ["GET", "/demo?fragment=1&starred=1", { kind: "grid" }],
    ["GET", `/demo?fragment=1&ids=${ID},b`, { kind: "tiles", ids: [ID, "b"] }],
    ["GET", "/e/demo/slideshow/photos?after=x", { kind: "new-photos", after: "x" }],
    ["GET", "/e/demo/slideshow/photos", { kind: "new-photos", after: "" }],
    ["POST", "/e/demo/photos", { kind: "add-photo" }],
    ["POST", "/e/demo/photos/known", { kind: "known-photo" }],
    ["POST", "/e/demo/photos/delete", { kind: "delete-photos" }],
    ["POST", "/e/demo/upload-failed", { kind: "upload-failed" }],
    ["GET", `/e/demo/photos/${ID}/thumb?r=1`, { kind: "photo-file", id: ID }],
    ["GET", `/e/demo/photos/${ID}/display`, { kind: "photo-file", id: ID }],
    ["GET", `/e/demo/photos/${ID}/original`, { kind: "photo-file", id: ID }],
    ["GET", `/e/demo/photos/${ID}/like`, { kind: "likers", id: ID }],
    ["POST", `/e/demo/photos/${ID}/like`, { kind: "like", id: ID, isLiked: true }],
    ["DELETE", `/e/demo/photos/${ID}/like`, { kind: "like", id: ID, isLiked: false }],
    ["GET", `/e/demo/photos/${ID}/comments`, { kind: "comments", id: ID }],
    ["POST", `/e/demo/photos/${ID}/comments`, { kind: "add-comment", id: ID }],
    ["POST", `/e/demo/photos/${ID}/report`, { kind: "report", id: ID }],
    ["POST", `/e/demo/photos/${ID}/delete`, { kind: "delete-photo", id: ID }],
  ])("reads %s %s", (method, path, expected) => {
    expect(ask(method, path)).toEqual(expected);
  });

  it("reads the paths of a sample other than the wedding by its own token", () => {
    expect(ask("POST", "/e/demo/trip/photos", "demo/trip")).toEqual({ kind: "add-photo" });
    expect(ask("POST", `/e/demo/trip/photos/${ID}/like`, "demo/trip")).toEqual({ kind: "like", id: ID, isLiked: true });
    expect(ask("POST", "/e/demo/trip/photos", "demo")).toEqual({ kind: "refused" });
  });

  it("refuses anything else about an event, so it is never sent", () => {
    const paths = ["/demo", "/e/demo", "/e/demo/", "/e/demo/name", "/e/demo/digest", "/e/demo/zip-link", "/e/demo/photos/direct", "/e/demo/clips", `/e/demo/photos/${ID}/cover`, `/e/${"a".repeat(32)}/photos`];
    for (const path of paths) for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect(ask(method, path), `${method} ${path}`).toEqual({ kind: "refused" });
    expect(ask("GET", "/e/demo/digest")).toEqual({ kind: "refused" });
  });

  it("leaves signing in and the site's own files to the server", () => {
    expect(ask("POST", "/login")).toEqual({ kind: "from-server" });
    expect(ask("GET", "/assets/heic.1.js")).toEqual({ kind: "from-server" });
  });
});
