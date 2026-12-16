// Runs work on every item with at most `limit` running at once, keeping the results in item order.
// Rejects as soon as one item fails, and starts no new items after that.
export async function mapFewAtATime<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  let hasFailed = false;
  async function runLane(): Promise<void> {
    while (next < items.length && !hasFailed) {
      const index = next++;
      try {
        results[index] = await work(items[index]!);
      } catch (error) {
        hasFailed = true;
        throw error;
      }
    }
  }
  const laneCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: laneCount }, runLane));
  return results;
}
