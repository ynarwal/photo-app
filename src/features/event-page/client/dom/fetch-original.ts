import { usesDirectStorage } from "./send-direct";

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
