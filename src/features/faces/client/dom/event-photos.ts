// The event's photos as this person's grid shows them, so the face check only ever sees photos they may already open.

const IDS_PER_PAGE = 600;

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

// Every photo id in the grid, newest first.
export async function visiblePhotoIds(token: string): Promise<string[]> {
  const ids: string[] = [];
  let after = "";
  for (;;) {
    const cursor = after ? `&after=${encodeURIComponent(after)}` : "";
    const response = await fetch(`/e/${token}?fragment=1&limit=${IDS_PER_PAGE}${cursor}`);
    if (!response.ok) throw new Error("Couldn’t load this event’s photos.");
    const page = parse(await response.text());
    for (const button of page.querySelectorAll<HTMLElement>("#grid button.open")) {
      if (button.dataset.id) ids.push(button.dataset.id);
    }
    after = page.getElementById("grid-end")?.dataset.cursor ?? "";
    if (!after) return ids;
  }
}

// The grid's own tile for one photo, or null when it is no longer there.
export async function tileFor(token: string, id: string): Promise<HTMLElement | null> {
  const response = await fetch(`/e/${token}?fragment=1&ids=${encodeURIComponent(id)}`).catch(() => null);
  if (!response?.ok) return null;
  const tile = parse(await response.text()).querySelector<HTMLElement>("#grid figure");
  const image = tile?.querySelector("img");
  image?.addEventListener("load", () => image.classList.add("loaded"), { once: true });
  return tile ?? null;
}
