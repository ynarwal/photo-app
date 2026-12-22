import { toBase64Url } from "../../../../core/bytes";
import { failureMessage, refusalMessage } from "../_passkey";

export const text = (buffer: ArrayBuffer) => toBase64Url(new Uint8Array(buffer));

export function hasPasskeys(neverOn: string | undefined): boolean {
  return "PublicKeyCredential" in window && location.hostname !== neverOn;
}

class Refused extends Error {}

export async function postJson(path: string, body: object = {}): Promise<unknown> {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const answer: unknown = await response.json();
  const refusal = refusalMessage(answer);
  if (refusal !== null) throw new Refused(refusal);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return answer;
}

// Runs one try at a time, and shows why it failed unless the person closed the passkey dialog themselves.
export async function tryPasskey(button: HTMLButtonElement, error: HTMLElement, fallback: string, attempt: () => Promise<void>): Promise<void> {
  error.hidden = true;
  button.disabled = true;
  try {
    await attempt();
  } catch (failure) {
    const message = failure instanceof Refused ? failure.message : failureMessage(failure instanceof Error ? failure.name : "", fallback);
    error.textContent = message;
    error.hidden = message === null;
  } finally {
    button.disabled = false;
  }
}
