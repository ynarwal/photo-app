export function tentName(typed: string, sampleName: string, longAfter: number): { name: string; isLong: boolean } {
  const name = typed.trim() || sampleName;
  return { name, isLong: Array.from(name).length > longAfter };
}

export function tentNews(name: string): string {
  return `The table tent says “${name}”.`;
}
