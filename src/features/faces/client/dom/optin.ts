// Saves whether the guest uses "Photos I'm in", and moves the switch under "Your name" to match. Says whether it was saved.
export async function saveOptin(token: string, optin: boolean): Promise<boolean> {
  const response = await fetch(`/e/${token}/faces`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optin }) }).catch(() => null);
  const isSaved = response?.ok === true;
  const optinSwitch = document.getElementById("optin-switch");
  if (isSaved && optinSwitch instanceof HTMLInputElement) optinSwitch.checked = optin;
  return isSaved;
}
