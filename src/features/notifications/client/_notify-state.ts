import type { NotificationStatus } from "../protocol";

export type Device = { userAgent: string; touchPoints: number; isStandalone: boolean; canPush: boolean; permission: "default" | "denied" | "granted" };
export type NotifyState = "on" | "off" | "blocked" | "needs-home-screen" | "unsupported";
export type NotifyView = { value: string; note: string; button: "Turn on" | "Turn off" | null };

export function notifyState({ userAgent, touchPoints, isStandalone, canPush, permission }: Device, isOn: boolean): NotifyState {
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  const isIPad = /Macintosh/.test(userAgent) && touchPoints > 1;
  const isIos = /iPhone|iPad/.test(userAgent) || isIPad;
  if (isIos && !isStandalone) return "needs-home-screen";
  if (!canPush) return "unsupported";
  if (permission === "denied") return "blocked";
  return isOn && permission === "granted" ? "on" : "off";
}

export function parseStatus(answer: unknown): NotificationStatus {
  const hasFields = typeof answer === "object" && answer !== null && "publicKey" in answer && "isOn" in answer;
  const publicKey = hasFields && typeof answer.publicKey === "string" ? answer.publicKey : null;
  return { publicKey, isOn: hasFields && answer.isOn === true };
}

const HOST_PROMISE = "We’ll tell you on this device when guests add photos, even when your browser is minimised. At most one notification every five minutes.";
const GUEST_PROMISE = "We’ll tell you on this device when others add photos, even when your browser is minimised. At most one notification an hour.";

export const NOTIFY_VIEWS: Record<NotifyState, NotifyView> = {
  on: { value: "On", note: `Notifications are on. ${HOST_PROMISE}`, button: "Turn off" },
  off: { value: "Off", note: HOST_PROMISE, button: "Turn on" },
  blocked: { value: "Blocked", note: "Notifications are blocked for this site. Allow them in your browser or phone settings, then come back here.", button: null },
  "needs-home-screen": {
    value: "Off",
    note: "On iPhone and iPad this works from your Home Screen. Tap Share, then Add to Home Screen. Open the app from there and turn notifications on.",
    button: null,
  },
  unsupported: { value: "Off", note: "This browser can’t show notifications. Try Chrome, Edge, Firefox or Safari.", button: null },
};

export function notifyView(state: NotifyState, isGuest: boolean): NotifyView {
  const view = NOTIFY_VIEWS[state];
  const isPromise = view.note.includes(HOST_PROMISE);
  return isGuest && isPromise ? { ...view, note: view.note.replace(HOST_PROMISE, GUEST_PROMISE) } : view;
}
