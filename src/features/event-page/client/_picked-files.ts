type PickedFile = { name: string; size: number; lastModified: number };

// Leaves out files that are already waiting to be sent, and ones picked twice.
export function newFiles<T extends PickedFile>(picked: Iterable<T>, queued: PickedFile[]): T[] {
  const isSame = (a: PickedFile, b: PickedFile) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
  const files: T[] = [];
  for (const file of picked) {
    const isKnown = [...queued, ...files].some((other) => isSame(other, file));
    if (!isKnown) files.push(file);
  }
  return files;
}
