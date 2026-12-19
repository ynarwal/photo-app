import { linkedPhotoId } from "./_photo-link";

export type View = { sort: string; by: string };

// The sort and filter from the guest's last visit, or null when the page should stay as the server sent it: the link
// asks for something itself, or the saved view is the one already showing.
export function viewToRestore(stored: string | null, { search, hash }: { search: string; hash: string }): View | null {
  const params = new URLSearchParams(search);
  const linkHasView = ["sort", "by", "mine"].some((key) => params.has(key));
  const linkOpensSomething = hash.startsWith("#album") || linkedPhotoId(hash) !== null;
  if (linkHasView || linkOpensSomething) return null;
  const view = parseView(stored);
  return view.sort || view.by ? view : null;
}

function parseView(stored: string | null): View {
  const saved: unknown = JSON.parse(stored || "{}");
  if (typeof saved !== "object" || saved === null) return { sort: "", by: "" };
  const sort = "sort" in saved && typeof saved.sort === "string" && saved.sort !== "newest" ? saved.sort : "";
  const by = "by" in saved && typeof saved.by === "string" ? saved.by : "";
  return { sort, by };
}
