import { usesDirectStorage } from "./send-direct";

const STILL_ARRIVING = 409;

// The server's words for a photo whose original hasn't arrived yet, or null for any other failure.
export async function stillArriving(response: Response): Promise<string | null> {
  return response.status === STILL_ARRIVING ? response.text() : null;
}

// Reads the original straight from R2 when that is switched on, and through the Worker when it is off or doesn't work.
// A photo whose original is still arriving answers the same both ways, so it isn't asked twice.
export async function fetchOriginal(url: string): Promise<Response> {
  if (!usesDirectStorage()) return fetch(url);
  try {
    const response = await fetch(`${url}?direct=1`);
    if (response.ok || response.status === STILL_ARRIVING) return response;
    console.warn(`Reading straight from storage answered ${response.status}.`);
  } catch (error) {
    console.warn("Reading straight from storage failed.", error);
  }
  return fetch(url);
}
