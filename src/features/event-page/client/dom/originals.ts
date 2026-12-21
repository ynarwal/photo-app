// The second step of a photo sent small copies first: its original, sent once no photo is waiting for its small copies.
// These photos are already in the grid, so they have no tile and never count as failed uploads.
import { ConverterMissing, type Prepared } from "../_prepare";
import { CONNECTION_DROPPED, type OriginalOutcome } from "../_send-photo";
import type { UnsentEntry } from "../_unsent";
import { afterOriginal, retryDelayMs } from "../_upload-queue";
import type { SendWatch } from "./photo-details";
import { sendOriginal } from "./send-photo";

type State = "waiting" | "sending" | "retrying" | "paused";
export type Original = { storeId: IDBValidKey | undefined; photoId: string; file: File; prepared: Prepared | null; state: State; attempts: number; timer: number };

type Setup = {
  token: string;
  watch: SendWatch;
  copiesOf(storeId: IDBValidKey | undefined, file: File): Promise<Prepared>;
  forget(storeId: IDBValidKey | undefined): void;
  ready(): void;
};

export function createOriginals({ token, watch, copiesOf, forget, ready }: Setup) {
  const queue: Original[] = [];

  function add(storeId: IDBValidKey | undefined, photoId: string, file: File, prepared: Prepared | null): void {
    queue.push({ storeId, photoId, file, prepared, state: "waiting", attempts: 0, timer: 0 });
  }

  // Queues the stored photos already in the event, and gives back the rest, which still need their small copies sent.
  function restore(entries: UnsentEntry[]): UnsentEntry[] {
    const rest: UnsentEntry[] = [];
    for (const entry of entries) {
      if (entry.photoId === null) rest.push(entry);
      else add(entry.id, entry.photoId, entry.file, null);
    }
    return rest;
  }

  function drop(job: Original): void {
    clearTimeout(job.timer);
    queue.splice(queue.indexOf(job), 1);
    forget(job.storeId);
  }

  async function attempt(job: Original): Promise<OriginalOutcome> {
    try {
      if (!job.prepared) job.prepared = await copiesOf(job.storeId, job.file);
    } catch (err) {
      return err instanceof ConverterMissing ? CONNECTION_DROPPED : { kind: "turned-down", message: "The photo can’t be read any more." };
    }
    return sendOriginal(token, job.photoId, job.prepared, watch).catch(() => CONNECTION_DROPPED);
  }

  async function send(job: Original): Promise<void> {
    job.state = "sending";
    const outcome = await attempt(job);
    const next = afterOriginal(outcome, job.attempts);
    if (outcome.kind === "turned-down") console.warn(`The full-size copy of photo ${job.photoId} was turned down: ${outcome.message}`);
    if (next === "done" || next === "give up") {
      drop(job);
      return;
    }
    if (next === "pause") {
      job.state = "paused";
      return;
    }
    job.state = "retrying";
    job.timer = window.setTimeout(() => {
      job.state = "waiting";
      ready();
    }, retryDelayMs(job.attempts));
    job.attempts++;
  }

  // When the signal comes back or the page is shown again, nothing waits out its backoff.
  function retryNow(): void {
    for (const job of queue.filter((j) => j.state === "retrying" || j.state === "paused")) {
      clearTimeout(job.timer);
      if (job.state === "paused") job.attempts = 0;
      job.state = "waiting";
    }
  }

  return { queue, add, restore, send, retryNow };
}
