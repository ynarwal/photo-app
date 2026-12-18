const KINDS = ["album", "highlights", "liked", "person"] as const;
type AlbumNameRow = { id: number; name: string; is_challenge: number };
type PrintRow = { kind: (typeof KINDS)[number]; ref: string; photos: number; photo_id: string };

// `ref` is what opening the card asks the grid for: an album's id or a guest's name.
export type Card = { show: PrintRow["kind"]; ref: string; name: string; photos: number; isChallenge: boolean; prints: string[] };
export type Shelf = { albums: Card[]; people: Card[] };

export function toAlbumName(row: unknown): AlbumNameRow {
  const hasColumns = typeof row === "object" && row !== null && "id" in row && "name" in row && "is_challenge" in row;
  if (!hasColumns) throw new Error("An album row is missing a column");
  const { id, name, is_challenge } = row;
  const hasTypes = typeof id === "number" && typeof name === "string" && typeof is_challenge === "number";
  if (!hasTypes) throw new Error("An album row has a column of the wrong type");
  return { id, name, is_challenge };
}

export function toPrint(row: unknown): PrintRow {
  const hasColumns = typeof row === "object" && row !== null && "kind" in row && "ref" in row && "photos" in row && "photo_id" in row;
  if (!hasColumns) throw new Error("An albums view print row is missing a column");
  const { ref, photos, photo_id } = row;
  const kind = KINDS.find((it) => it === row.kind);
  const hasTypes = kind !== undefined && typeof ref === "string" && typeof photos === "number" && typeof photo_id === "string";
  if (!hasTypes) throw new Error("An albums view print row has a column of the wrong type");
  return { kind, ref, photos, photo_id };
}

// Rows come best print first within each card.
export function shelfOf(names: AlbumNameRow[], rows: PrintRow[]): Shelf {
  const printsOf = (kind: PrintRow["kind"], ref: string) => rows.filter((row) => row.kind === kind && row.ref === ref);
  const card = (show: PrintRow["kind"], ref: string, name: string, isChallenge = false): Card => {
    const prints = printsOf(show, ref);
    return { show, ref, name, photos: prints[0]?.photos ?? 0, isChallenge, prints: prints.map((row) => row.photo_id) };
  };
  const made = names.map(({ id, name, is_challenge }) => card("album", String(id), name, is_challenge === 1));
  const sorted = [card("highlights", "", "Highlights"), card("liked", "", "Most liked")].filter((it) => it.photos > 0);
  const people = rows.filter((row) => row.kind === "person").map((row) => card("person", row.ref, row.ref));
  return { albums: [...made, ...sorted], people: people.sort((a, b) => b.photos - a.photos || a.name.localeCompare(b.name, undefined, { numeric: true })) };
}
