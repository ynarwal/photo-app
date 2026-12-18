export type Reading = { tops: number[]; line: number; isAtEnd: boolean; followed: number };

// `tops` are the sections' distances from the top of the screen, in page order, and `followed` is the one last jumped to, or -1.
// At the end of the page several sections can be on screen and none of them can scroll up to the line.
export function currentSection({ tops, line, isAtEnd, followed }: Reading): number {
  const followedTop = tops[followed] ?? -1;
  if (isAtEnd) return followedTop >= 0 ? followed : tops.length - 1;
  const reached = tops.filter((top) => top <= line).length;
  return Math.max(0, reached - 1);
}
