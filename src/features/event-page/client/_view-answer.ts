// What the guest page does when another view of the grid (a tab, a filter or a sort) doesn't load.

export type ViewAnswer = { kind: "loaded"; html: string } | { kind: "refused" } | { kind: "no-answer" };
export type FailedView = { kind: "leave" } | { kind: "stay"; message: string };

export function afterFailedView(answer: "refused" | "no-answer", album: string): FailedView {
  if (album === "starred") return { kind: "stay", message: "Couldn’t open Highlights. Try again." };
  if (album) return { kind: "stay", message: "Couldn’t open the album. Try again." };
  // The link may have been revoked, so the server's own page takes over.
  if (answer === "refused") return { kind: "leave" };
  return { kind: "stay", message: "Couldn’t load the photos. Try again." };
}
