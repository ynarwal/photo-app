// The server's own words about what went wrong, or null when it sent none or a whole web page.
export function serverWords(text: string): string | null {
  const words = text.trim();
  const isPage = words.startsWith("<");
  return words === "" || isPage ? null : words;
}
