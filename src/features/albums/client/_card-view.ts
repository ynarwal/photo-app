export type CardView = { changes: Record<string, string>; album: string };

// What the grid shows for a card. Any earlier person or "Mine" filter goes, so the grid holds as many photos as the card says.
export function cardView(show: string, ref: string): CardView {
  const everyone = { by: "", mine: "" };
  if (show === "person") return { changes: { ...everyone, by: ref }, album: "" };
  if (show === "liked") return { changes: { ...everyone, sort: "liked" }, album: "" };
  if (show === "highlights") return { changes: everyone, album: "starred" };
  return { changes: everyone, album: ref };
}

// The sort goes back to the one before a "Most liked" card changed it. Null means no card did.
export function wholeEvent(sortBefore: string | null): CardView {
  const everyone = { by: "", mine: "" };
  return { changes: sortBefore === null ? everyone : { ...everyone, sort: sortBefore }, album: "" };
}

// The view Back or Forward landed on, or null for the whole event. The grid reads the filters and sort from the address itself.
export function viewInAddress(search: string, hash: string): CardView | null {
  const params = new URLSearchParams(search);
  const album = hash.startsWith("#album-") ? hash.slice("#album-".length) : "";
  const isFiltered = ["by", "mine", "sort"].some((key) => params.has(key));
  return album || isFiltered ? { changes: {}, album } : null;
}
