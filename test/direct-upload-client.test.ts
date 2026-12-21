import { describe, expect, it } from "vitest";
import { parseLink, parseLinks, parseSaved, sentPercent, startOutcome } from "../src/features/event-page/client/_direct-upload";

describe("startOutcome", () => {
  it("sends the files to storage only when the server handed out links", () => {
    expect(startOutcome(201, "{}")).toEqual({ kind: "ready" });
  });

  it("goes through the Worker when direct uploads are off", () => {
    expect(startOutcome(404, "Not found")).toEqual({ kind: "switched-off" });
  });

  it("keeps the server's reason when it turns the photo down", () => {
    expect(startOutcome(413, "Photos must be under 25 MB.")).toEqual({ kind: "turned-down", message: "Photos must be under 25 MB." });
    expect(startOutcome(429, "Too many.").kind).toBe("limited");
    expect(startOutcome(503, "").kind).toBe("temporary");
  });
});

describe("sentPercent", () => {
  it("adds up every file's bytes", () => {
    expect(sentPercent([0, 0, 0], 200)).toBe(0);
    expect(sentPercent([100, 10, 40], 200)).toBe(75);
    expect(sentPercent([180, 10, 40], 200)).toBe(100);
  });
});

describe("reading the server's answers", () => {
  const link = { url: "https://account.r2.example/bucket/a", headers: { "content-type": "image/png" } };

  it("takes the links as sent", () => {
    const links = { id: "p1", original: link, thumb: link, display: link };
    expect(parseLinks(JSON.stringify(links))).toEqual(links);
  });

  it("throws when a link is missing, so the photo goes through the Worker", () => {
    expect(() => parseLinks(JSON.stringify({ id: "p1", original: link, thumb: link }))).toThrow();
    expect(() => parseLinks(JSON.stringify({ original: link, thumb: link, display: link }))).toThrow();
  });

  it("takes the saved photo, with its album when it has one", () => {
    expect(parseSaved('{"id":"p1","pending":false,"saveName":"a.png"}')).toEqual({ id: "p1", pending: false, saveName: "a.png", awaitingOriginal: false });
    expect(parseSaved('{"id":"p1","pending":true,"saveName":"a.png","album":"4"}')).toEqual({ id: "p1", pending: true, saveName: "a.png", album: "4", awaitingOriginal: false });
    expect(() => parseSaved("{}")).toThrow();
  });

  it("takes no original link to mean the original goes later, but still needs the small copies' links", () => {
    expect(parseLinks(JSON.stringify({ id: "p1", thumb: link, display: link }))).toEqual({ id: "p1", original: null, thumb: link, display: link });
    expect(() => parseLinks(JSON.stringify({ id: "p1", original: link, display: link }))).toThrow();
    expect(() => parseLinks(JSON.stringify({ id: "p1", original: "nope", thumb: link, display: link }))).toThrow();
  });

  it("says when the saved photo still awaits its original, only for a plain true", () => {
    expect(parseSaved('{"id":"p1","pending":false,"saveName":"a.png","awaitingOriginal":true}').awaitingOriginal).toBe(true);
    expect(parseSaved('{"id":"p1","pending":false,"saveName":"a.png","awaitingOriginal":"yes"}').awaitingOriginal).toBe(false);
  });

  it("reads a single write link, as the original's link comes on its own", () => {
    expect(parseLink({ url: "https://r2.example/o", headers: { "if-none-match": "*" } })).toEqual({ url: "https://r2.example/o", headers: { "if-none-match": "*" } });
    expect(() => parseLink({ headers: {} })).toThrow();
  });
});
