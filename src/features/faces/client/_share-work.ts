// Shares photos between helpers that work at the same time.

export type Helper = (photoId: string) => Promise<"checked" | "stopped">;

// Each helper takes the next photo when it's free. One that stops hands its photo back for the others, and the number nobody checked comes back.
export async function shareWork(photoIds: readonly string[], helpers: readonly Helper[]): Promise<number> {
  const waiting = [...photoIds];
  const keepTaking = async (help: Helper) => {
    for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
      if ((await help(id)) === "checked") continue;
      waiting.unshift(id);
      return;
    }
  };
  await Promise.all(helpers.map(keepTaking));
  return waiting.length;
}
