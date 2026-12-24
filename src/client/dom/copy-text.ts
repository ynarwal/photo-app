// False when it wasn't copied: some in-app browsers have no clipboard, and others refuse.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    console.warn("Couldn’t copy.", error);
    return false;
  }
}
