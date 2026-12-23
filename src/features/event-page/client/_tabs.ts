// Which tab the grid belongs to: "" for all photos, "mine", "starred" or an album's id.
export function tabKey(album: string, isMine: boolean): string {
  return album === "" && isMine ? "mine" : album;
}

export type TabTap = "open" | "keep-loading" | "stop-loading";

// `loading` is the tab whose photos are on their way, or null.
export function tabTapMeans(tapped: string, { shown, loading }: { shown: string; loading: string | null }): TabTap {
  if (loading === null) return "open";
  if (tapped === loading) return "keep-loading";
  return tapped === shown ? "stop-loading" : "open";
}
