import { describe, expect, it } from "vitest";
import { packHandoff, recentTurns, unpackHandoff } from "../src/features/host-agent/client/_conversation";
import type { Turn } from "../src/features/host-agent/protocol";

const FIRST: Turn[] = [
  { role: "user", text: "Turn off comments" },
  { role: "assistant", text: "", calls: [{ id: "a", name: "set_switch", arguments: "{}" }] },
  { role: "result", callId: "a", text: "Done: Turn off comments." },
  { role: "assistant", text: "Comments are off.", calls: [] },
];
const SECOND: Turn[] = [
  { role: "user", text: "Now likes" },
  { role: "assistant", text: "", calls: [{ id: "b", name: "set_switch", arguments: "{}" }] },
  { role: "result", callId: "b", text: "Done: Turn off likes." },
];
const sizeOf = (turns: Turn[]) => JSON.stringify(turns).length;

describe("recentTurns", () => {
  it("keeps everything that fits", () => {
    const turns = [...FIRST, ...SECOND];
    expect(recentTurns(turns, sizeOf(turns))).toEqual(turns);
  });

  it("drops the oldest exchange whole, so no tool result loses its call", () => {
    const turns = [...FIRST, ...SECOND];
    expect(recentTurns(turns, sizeOf(turns) - 1)).toEqual(SECOND);
  });

  it("keeps the last exchange even when it is too long by itself", () => {
    expect(recentTurns([...FIRST, ...SECOND], 1)).toEqual(SECOND);
  });
});

describe("the handoff to a new event's page", () => {
  const saved = packHandoff("/host/events/7", SECOND);

  it("carries the conversation to that page", () => {
    expect(unpackHandoff(saved, "/host/events/7")).toEqual(SECOND);
  });

  it("gives nothing to another page, or when nothing was saved", () => {
    expect(unpackHandoff(saved, "/host/events/8")).toBeNull();
    expect(unpackHandoff(null, "/host/events/7")).toBeNull();
  });
});
