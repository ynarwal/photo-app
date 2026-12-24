export type View = { sort: string; by: string };

// A group with nothing checked, like the names after the host deleted one guest's photos, changes nothing.
export function changedChoices(shown: View, chosen: { sort: string | null; by: string | null }): Partial<View> | null {
  const changes: Partial<View> = {};
  if (chosen.sort !== null && chosen.sort !== shown.sort) changes.sort = chosen.sort;
  if (chosen.by !== null && chosen.by !== shown.by) changes.by = chosen.by;
  return Object.keys(changes).length === 0 ? null : changes;
}
