import { byId } from "../../../client/dom/find";
import { hideToast, showError } from "../../../client/dom/toast";
import { notifyState, notifyView, parseStatus } from "./_notify-state";

const note = byId("notifications-note");
const button = byId("notifications-switch", HTMLButtonElement);
const ROUTE = button.dataset.route ?? "";
const IS_GUEST = button.dataset.for === "guest";
const CANT_SAVE = "Couldn’t save. Try again.";
const HAS_PUSH = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let canPush = HAS_PUSH;
let publicKey: string | null = null;
let isOn = false;

function post(path: string, body: object): Promise<Response> {
  return fetch(ROUTE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

// The host's row, which opens a sheet, or the guest's setting under Your name.
function entry(): HTMLElement | null {
  return document.getElementById(IS_GUEST ? "notify-me" : "notifications-row");
}

function show(): void {
  const shown = entry();
  if (!shown || publicKey === null) return;
  const device = {
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
    isStandalone: matchMedia("(display-mode: standalone)").matches,
    canPush,
    permission: HAS_PUSH ? Notification.permission : "default",
  };
  const state = notifyState(device, isOn);
  const view = notifyView(state, IS_GUEST);
  const value = shown.querySelector(".value");
  if (value) value.textContent = view.value;
  shown.hidden = IS_GUEST && state === "unsupported";
  note.textContent = view.note;
  button.hidden = view.button === null;
  button.textContent = view.button;
  button.classList.toggle("secondary", IS_GUEST || state === "on");
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!canPush) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  try {
    return (await registration?.pushManager.getSubscription()) ?? null;
  } catch {
    // Firefox has push but refuses it in some windows, such as private ones.
    canPush = false;
    return null;
  }
}

async function load(): Promise<void> {
  const subscription = await currentSubscription();
  const res = await post("/status", { endpoint: subscription?.endpoint ?? null });
  if (!res.ok) return;
  ({ publicKey, isOn } = parseStatus(await res.json()));
  show();
}

async function turnOn(applicationServerKey: string): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return;
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  const { endpoint, keys } = subscription.toJSON();
  const res = await post("", { endpoint, ...keys });
  if (!res.ok) throw new Error(`turning on notifications answered ${res.status}`);
  isOn = true;
}

// The browser keeps its subscription, because this person's other events may use it.
async function turnOff(): Promise<void> {
  const subscription = await currentSubscription();
  if (subscription) {
    const res = await post("/off", { endpoint: subscription.endpoint });
    if (!res.ok) throw new Error(`turning off notifications answered ${res.status}`);
  }
  isOn = false;
}

button.addEventListener("click", async () => {
  if (publicKey === null) return;
  button.disabled = true;
  try {
    await (isOn ? turnOff() : turnOn(publicKey));
    hideToast(CANT_SAVE);
  } catch (error) {
    console.error(error);
    showError(CANT_SAVE);
  }
  button.disabled = false;
  show();
});

// Saving another setting redraws the rows from the server, which doesn't know this device.
document.addEventListener("settings-refreshed", show);
// A guest's page asks nothing until they open Your name.
if (IS_GUEST) document.getElementById("me")?.addEventListener("click", () => void load());
else if (entry()) void load();
