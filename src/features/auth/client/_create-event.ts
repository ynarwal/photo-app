const UNNAMED = "Your event";

export function eventNameOnSign(typed: string, longAfter: number): { text: string; isLong: boolean } {
  const text = typed.trim() || UNNAMED;
  return { text, isLong: text.length > longAfter };
}
