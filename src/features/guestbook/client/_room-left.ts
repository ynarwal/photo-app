const FIRST_WARNING = 50;
const STEP = 10;

// What a screen reader hears as a note nears its limit. The words change every ten letters, so it doesn't talk over each one.
export function roomLeftNews(length: number, max: number): string {
  const left = max - length;
  if (left > FIRST_WARNING) return "";
  if (left <= 0) return "No room for more letters";
  return `About ${Math.ceil(left / STEP) * STEP} letters left`;
}
