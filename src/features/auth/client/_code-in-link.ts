export function codeInLink(fragment: string): string | null {
  return /^#([0-9]{6})$/.exec(fragment)?.[1] ?? null;
}
