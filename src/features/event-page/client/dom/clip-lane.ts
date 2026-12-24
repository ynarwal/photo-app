// Takes videos through checking, copying and sending beside the photo queue. _clip-lane.ts decides what goes next.
import { cantReadClipMessage, clipType, lengthRefusal } from "../_clip-file";
import { nextClipSteps, type CheckedClip, type ClipWork } from "../_clip-lane";
import type { SpeedMeter } from "../_upload-speed";
import type { ClipJobs } from "./clip-jobs";
import { plainStill, seeClip } from "./clip-video";
import type { Saved } from "./photo-details";
import { sendClip } from "./send-clip";
import { permanent, type UploadError } from "./watched-request";

type LaneItem = { file: File; album: string; sharesLocation: boolean; state: string; attempts: number; clip: ClipWork | null };

type LaneHost<Item> = {
  token: string;
  unsent: Item[];
  jobs: ClipJobs;
  meter: SpeedMeter;
  photosSending(): number;
  claim(item: Item): Promise<void>;
  show(item: Item, state: "preparing" | "waiting" | "uploading"): void;
  progress(item: Item, pct: number): void;
  onChecked(item: Item): void;
  onReady(item: Item): void;
  onSent(item: Item, saved: Saved): void;
  onFailed(item: Item, error: UploadError): void;
  onMove(): void;
  onChange(): void;
};

type Step = "isChecking" | "isCopying" | "isSending";

function isConnectionLost(error: unknown): boolean {
  return error instanceof Error && "noAnswer" in error && error.noAnswer === true;
}

function refuseLong({ durationMs }: { durationMs: number }): void {
  const refusal = lengthRefusal(durationMs);
  if (refusal) throw permanent(refusal, true);
}

export function createClipLane<Item extends LaneItem>(host: LaneHost<Item>) {
  const { token, unsent, jobs } = host;
  const lane = { isChecking: false, isCopying: false, isSending: false };

  // Null when the worker can't do it. A dropped connection only means the worker hasn't arrived yet.
  async function inWorker<T>(work: Promise<T>): Promise<T | null> {
    try {
      return await work;
    } catch (error) {
      if (isConnectionLost(error)) throw error;
      console.warn("The clip worker couldn’t do this one.", error);
      return null;
    }
  }

  async function check({ file, sharesLocation }: Item, clip: ClipWork): Promise<void> {
    const read: CheckedClip | null = await inWorker(jobs.check(file, sharesLocation));
    if (read) refuseLong(read);
    const seen = read?.still ? null : await seeClip(file).catch(() => null);
    const size = read ?? seen;
    if (!size) throw permanent(cantReadClipMessage(file.name), true);
    refuseLong(size);
    const still = size.still ?? seen?.still ?? (await plainStill(size));
    const { durationMs, width, height } = size;
    clip.checked = { durationMs, width, height, still, details: read?.details ?? { takenAt: null, location: null } };
  }

  async function copy(item: Item, clip: ClipWork): Promise<void> {
    clip.copy = await inWorker(jobs.copy(item.file, (share) => host.progress(item, Math.round(share * 100))));
    clip.isCopyDone = true;
  }

  async function send(item: Item, work: ClipWork): Promise<Saved> {
    const type = clipType(item.file);
    if (!type || !work.checked) throw permanent(cantReadClipMessage(item.file.name), true);
    const watch = {
      activity: host.onMove,
      progress: (pct: number) => host.progress(item, pct),
      partStored: () => {
        item.attempts = 0;
      },
      meter: host.meter,
      photosSending: host.photosSending,
    };
    await host.claim(item);
    return sendClip(token, { file: item.file, type, album: item.album, checked: work.checked, work }, watch);
  }

  // Runs one step for one video, then looks for the next, whatever happened.
  function run<T>(step: Step, item: Item | undefined, work: (item: Item, clip: ClipWork) => Promise<T>, onDone: (item: Item, result: T) => void): void {
    if (!item?.clip) return;
    lane[step] = true;
    host.show(item, step === "isSending" ? "uploading" : "preparing");
    void work(item, item.clip)
      .then(
        (result) => onDone(item, result),
        (error: UploadError) => host.onFailed(item, error),
      )
      .then(() => {
        lane[step] = false;
        host.onChange();
      });
  }

  function ready(item: Item): void {
    host.progress(item, 0);
    host.show(item, "waiting");
  }

  return {
    isSending: () => lane.isSending,
    pump(): void {
      const isOnline = navigator.onLine;
      const next = nextClipSteps(unsent, { ...lane, isOnline, canPrepare: isOnline || jobs.isLoaded() });
      run("isChecking", next.check, check, (item) => {
        ready(item);
        host.onChecked(item);
      });
      run("isCopying", next.copy, copy, (item) => {
        ready(item);
        host.onReady(item);
      });
      run("isSending", next.send, send, host.onSent);
    },
  };
}
