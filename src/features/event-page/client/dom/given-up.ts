const givenUp = new Set<string>();

// Remembers an upload straight to storage that this page won't finish. The server holds room for it until it is told.
export function giveUp(id: string): void {
  givenUp.add(id);
}

// Puts the uploads given up on in the next upload's form. Call what it returns once the server has answered.
export function tellGivenUp(form: FormData): () => void {
  const told = [...givenUp];
  if (told.length > 0) form.append("gave_up", told.join(","));
  return () => told.forEach((id) => givenUp.delete(id));
}
