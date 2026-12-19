import { describe, expect, it } from "vitest";
import { viewToRestore } from "../src/features/event-page/client/_saved-view";

const PLAIN_LINK = { search: "", hash: "" };
const saved = (sort: string, by: string) => JSON.stringify({ sort, by });

describe("the view from a guest's last visit", () => {
  it("comes back when it differs from the one the page opens with", () => {
    expect(viewToRestore(saved("liked", ""), PLAIN_LINK)).toEqual({ sort: "liked", by: "" });
    expect(viewToRestore(saved("newest", "Cleo"), PLAIN_LINK)).toEqual({ sort: "", by: "Cleo" });
    expect(viewToRestore(saved("oldest", "Cleo"), { search: "?from=email", hash: "" })).toEqual({ sort: "oldest", by: "Cleo" });
  });

  it("needs no second load when it is the one already showing", () => {
    expect(viewToRestore(saved("newest", ""), PLAIN_LINK)).toBeNull();
    expect(viewToRestore("{}", PLAIN_LINK)).toBeNull();
    expect(viewToRestore(null, PLAIN_LINK)).toBeNull();
  });

  it("gives way to a link that opens a photo or an album, or picks its own view", () => {
    const links = [
      { search: "", hash: "#photo-abc" },
      { search: "", hash: "#album-7" },
      { search: "?sort=oldest", hash: "" },
      { search: "?by=Max", hash: "" },
      { search: "?mine=1", hash: "" },
    ];
    expect(links.map((link) => viewToRestore(saved("liked", "Cleo"), link))).toEqual(links.map(() => null));
  });
});
