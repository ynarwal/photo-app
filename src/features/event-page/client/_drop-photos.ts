// Which drags and pastes over the guest page add photos.

type Drag = { types: readonly string[]; startedHere: boolean; canAdd: boolean };

// "block" stops the browser from opening the file in place of the page.
export function dragAction({ types, startedHere, canAdd }: Drag): "add" | "block" | "ignore" {
  const isFromOutside = types.includes("Files") && !startedHere;
  if (!isFromOutside) return "ignore";
  return canAdd ? "add" : "block";
}

type Paste = { fileCount: number; isInField: boolean; canAdd: boolean };

export function addsPastedPhotos({ fileCount, isInField, canAdd }: Paste): boolean {
  return fileCount > 0 && !isInField && canAdd;
}
