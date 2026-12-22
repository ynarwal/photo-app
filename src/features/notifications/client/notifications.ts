import { byId, find } from "../../../client/dom/find";
import { showToast } from "../../../client/dom/toast";
import { NOTIFY_VIEWS, notifyState, parseStatus } from "./_notify-state";

const sheet = byId("notifications-sheet", HTMLDialogElement);
const note = byId("notifications-note");
const button = byId("notifications-switch", HTMLButtonElement);
const ROUTE = `/host/events/${sheet.dataset.eventId}/notifications`;
const CAN_PUSH = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let publicKey: string | null = null;
let isOn = false;

function post(path: string, body: object): Promise<Response> {
  return fetch(ROUTE + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

function show(): void {
  const row = document.getElementById("notifications-row");
  if (!row || publicKey === null) return;
  const device = {
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
    isStandalone: matchMedia("(display-mode: standalone)").matches,
    canPush: CAN_PUSH,
    permission: CAN_PUSH ? Notification.permission : "default",
  };
  const view = NOTIFY_VIEWS[notifyState(device, isOn)];
  find(row, ".value").textContent = view.value;
  row.hidden = false;
  note.textContent = view.note;
  button.hidden = view.button === null;
  button.textContent = view.button;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!CAN_PUSH) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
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

// The browser keeps its subscription, because the host's other events may use it.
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
  } catch (error) {
    console.error(error);
    showToast("Couldn’t save. Try again.");
  }
  button.disabled = false;
  show();
});

// Saving another setting redraws the rows from the server, which doesn't know this device.
document.addEventListener("settings-refreshed", show);
if (document.getElementById("notifications-row")) void load();
