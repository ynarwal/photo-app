import { CONNECTION_DROPPED, isStalled, stallTiming, type SendFailure } from "../_send-photo";

export type UploadError = Error & { permanent?: boolean; final?: boolean; limited?: boolean; full?: boolean; notStarted?: boolean; noAnswer?: boolean };

export function permanent(message: string, final = false): UploadError {
  const err: UploadError = new Error(message);
  err.permanent = true;
  err.final = final;
  return err;
}

export function errorFor(failure: SendFailure): UploadError {
  if (failure.kind === "turned-down") return permanent(failure.message);
  if (failure.kind === "full") return Object.assign(permanent(failure.message), { full: true });
  if (failure.kind === "not-started") return Object.assign(permanent(failure.message), { notStarted: true });
  if (failure.kind === "shut-out") return permanent(failure.message, true);
  const err: UploadError = new Error(failure.message);
  if (failure.kind === "limited") err.limited = true;
  if (failure === CONNECTION_DROPPED) err.noAnswer = true;
  return err;
}

export function connectionDropped(): UploadError {
  return errorFor(CONNECTION_DROPPED);
}

// Requests sent together share one clock, so a small file waiting behind a big one doesn't look stuck.
export type StallClock = { lastMoveAt: number };

type WatchedRequest = {
  method: "POST" | "PUT";
  url: string;
  headers?: Record<string, string>;
  body?: FormData | Blob;
  onSent(bytes: number, total: number): void;
  signal?: AbortSignal;
  clock?: StallClock;
};

// Rejects when the connection drops or nothing has moved for too long. Any answer resolves, whatever its status.
export function watchedRequest({ method, url, headers = {}, body, onSent, signal, clock = { lastMoveAt: Date.now() } }: WatchedRequest): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    const override: unknown = Reflect.get(window, "uploadStallMs");
    const { stallMs, checkEveryMs } = stallTiming(typeof override === "number" ? override : undefined);
    const watchdog = setInterval(() => {
      if (!isStalled(Date.now(), clock.lastMoveAt, stallMs)) return;
      xhr.abort();
    }, checkEveryMs);
    xhr.onloadend = () => clearInterval(watchdog);
    xhr.upload.onprogress = (p) => {
      clock.lastMoveAt = Date.now();
      onSent(p.loaded, p.total);
    };
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
    xhr.onerror = () => reject(connectionDropped());
    xhr.onabort = () => reject(connectionDropped());
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(body);
  });
}
