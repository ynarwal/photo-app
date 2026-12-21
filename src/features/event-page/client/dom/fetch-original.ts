import { usesDirectStorage } from "./send-direct";

export const STILL_ARRIVING = "Full size still arriving.";

// Reads the original straight from R2 when that is switched on, and through the Worker when it is off or doesn't work.
export async function fetchOriginal(url: string): Promise<Response> {
  if (!usesDirectStorage()) return fetch(url);
  try {
    const response = await fetch(`${url}?direct=1`);
    if (response.ok) return response;
    console.warn(`Reading straight from storage answered ${response.status}.`);
  } catch (error) {
    console.warn("Reading straight from storage failed.", error);
  }
  return fetch(url);
}

// A tile marked data-awaiting showed before its original arrived, which may have happened since, so ask for one byte to find out.
export async function isStillArriving(url: string, button: HTMLElement): Promise<boolean> {
  if (button.dataset.awaiting !== "1") return false;
  const response = await fetch(url, { headers: { range: "bytes=0-0" } }).catch(() => null);
  if (!response) return false;
  const isArriving = response.status === 409;
  if (!isArriving) delete button.dataset.awaiting;
  return isArriving;
}
