export type Saved = { id: string; pending: boolean; saveName: string };
export type UploadError = Error & { permanent?: boolean; final?: boolean; limited?: boolean };

type SendWatch = {
  activity(): void;
  progress(pct: number): void;
  measured(bytesPerSecond: number): void;
};

const STALL_ABORT_MS = 30000;

export function permanent(message: string, final = false): UploadError {
  const err: UploadError = new Error(message);
  err.permanent = true;
  err.final = final;
  return err;
}

export function sendPhoto(token: string, body: FormData, { activity, progress, measured }: SendWatch): Promise<Saved> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/e/" + token + "/photos");
    const startedAt = Date.now();
    let lastMoveAt = startedAt;
    const stallMs = (window as { uploadStallMs?: number }).uploadStallMs ?? STALL_ABORT_MS;
    const watchdog = setInterval(
      () => {
        if (Date.now() - lastMoveAt < stallMs) return;
        clearInterval(watchdog);
        xhr.abort();
        reject(new Error("The connection dropped."));
      },
      Math.min(1000, stallMs),
    );
    xhr.onloadend = () => clearInterval(watchdog);
    xhr.upload.onprogress = (p) => {
      lastMoveAt = Date.now();
      activity();
      if (p.lengthComputable) progress(Math.round((p.loaded / p.total) * 100));
    };
    xhr.onload = () => {
      activity();
      if (xhr.status === 201) {
        const sentBytes = [...body.values()].reduce((sum, part) => sum + (part instanceof Blob ? part.size : 0), 0);
        measured(sentBytes / Math.max(0.001, (Date.now() - startedAt) / 1000));
        resolve(JSON.parse(xhr.responseText) as Saved);
        return;
      }
      if (xhr.status === 429) {
        const err: UploadError = new Error((xhr.responseText || "Too many photos.") + " Try again in a while.");
        err.limited = true;
        reject(err);
        return;
      }
      const isTemporary = xhr.status >= 500 || xhr.status === 408;
      reject(isTemporary ? new Error("The server was busy.") : permanent(xhr.responseText || "The server turned it down."));
    };
    xhr.onerror = () => reject(new Error("The connection dropped."));
    xhr.send(body);
  });
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Asks the server whether the event already has this file; any failure just means "send it".
export async function findKnown(token: string, original: Blob): Promise<Saved | null> {
  try {
    const hash = await sha256Hex(original);
    const res = await fetch("/e/" + token + "/photos/known", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hash }),
    });
    if (!res.ok) return null;
    const found = (await res.json()) as { known: boolean; id: string; pending: boolean; saveName: string };
    return found.known ? { id: found.id, pending: found.pending, saveName: found.saveName } : null;
  } catch {
    return null;
  }
}
