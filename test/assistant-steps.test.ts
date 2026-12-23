import { describe, expect, it } from "vitest";
import { formFields, localTimeMs, readAnswer, resultText } from "../src/features/host-agent/client/_steps";

describe("localTimeMs", () => {
  it("reads a time in the browser's own time zone", () => {
    expect(localTimeMs("2027-03-15T09:30")).toBe(new Date(2027, 2, 15, 9, 30).getTime());
  });

  it.each(["2027-03-15", "tomorrow at nine", "2027-13-40T09:00", "2027-03-15T09:30Z", ""])("refuses %j", (value) => {
    expect(localTimeMs(value)).toBeNull();
  });
});

describe("formFields", () => {
  it("leaves the fields alone when there is no time", () => {
    expect(formFields({ likes: "0" }, null)).toEqual({ likes: "0" });
  });

  it("adds the time in milliseconds under its field", () => {
    const at = new Date(2027, 2, 15, 9, 0).getTime();
    expect(formFields({ reveal: "at" }, { field: "reveal_at", value: "2027-03-15T09:00" })).toEqual({ reveal: "at", reveal_at: String(at) });
  });

  it("gives no form when the time can't be read", () => {
    expect(formFields({ reveal: "at" }, { field: "reveal_at", value: "later" })).toBeNull();
  });
});

describe("readAnswer", () => {
  const PAGE = { ok: true, path: "/host/events/7", contentType: "text/html; charset=utf-8", body: "<html></html>" };

  it("counts a page that came back as saved", () => {
    expect(readAnswer(PAGE)).toEqual({ state: "saved" });
  });

  it("knows a redirect to the sign-in page isn't a save", () => {
    expect(readAnswer({ ...PAGE, path: "/login" })).toEqual({ state: "signed-out" });
  });

  it("passes on a route's own words when it refuses", () => {
    const refused = { ...PAGE, ok: false, contentType: "text/plain", body: "The colour comes with a paid plan." };
    expect(readAnswer(refused)).toEqual({ state: "failed", reason: "The colour comes with a paid plan." });
  });

  it("gives no reason when the failure is a whole page", () => {
    expect(readAnswer({ ...PAGE, ok: false })).toEqual({ state: "failed", reason: null });
  });
});

describe("resultText", () => {
  it("tells the model what happened to each step, one line each", () => {
    const text = resultText([
      { state: "done", label: "Turn off comments" },
      { state: "failed", label: "Turn on approval", reason: "Approval comes with a paid plan." },
      { state: "declined", label: "Turn on Just me" },
      { state: "offered", label: "Set a password" },
      { state: "not-here", label: "Open the slideshow" },
      { state: "not-run", label: "Add The first dance" },
    ]);
    expect(text.split("\n")).toEqual([
      "Done: Turn off comments.",
      "Failed: Turn on approval. Approval comes with a paid plan.",
      'Failed: the host refused "Turn on Just me". It was not changed. Tell them it is still as it was.',
      "Shown to the host as a button, for them to finish: Set a password.",
      "Not available for this event: Open the slideshow.",
      "Not done yet: Add The first dance.",
    ]);
  });
});
