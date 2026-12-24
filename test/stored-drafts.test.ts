import { describe, expect, it } from "vitest";
import { draftsToStore, parseDrafts, type Field } from "../src/features/host-event-page/client/_drafts";

const note: Field = { form: "/host/events/1/welcome", name: "note", kind: "textarea", value: "Hello", saved: "" };

describe("unsaved words kept for Back", () => {
  it("come back as they were typed", () => {
    expect(parseDrafts(draftsToStore([note]))).toEqual([{ form: note.form, name: "note", value: "Hello" }]);
  });

  it("never include a password", () => {
    expect(draftsToStore([{ ...note, name: "password", kind: "password", value: "secret" }])).toBe("[]");
  });

  it("are none when nothing usable was stored", () => {
    expect(parseDrafts(null)).toEqual([]);
    expect(parseDrafts('{"form":"x"}')).toEqual([]);
    expect(parseDrafts('[null, {"form":"x"}, 3]')).toEqual([]);
  });
});
