// The guest's "Find photos I'm in" switch, present only when the host turned faces on and the guest has a name.

function setUpOptin(): void {
  const optinRow = document.getElementById("optin-row");
  const optinSwitch = document.getElementById("optin-switch");
  const optinStatus = document.getElementById("optin-status");
  if (!optinRow || !optinStatus || !(optinSwitch instanceof HTMLInputElement)) return;
  const token = optinRow.dataset.token ?? "";
  optinSwitch.addEventListener("change", async () => {
    const want = optinSwitch.checked;
    optinStatus.textContent = "";
    const res = await fetch(`/e/${token}/faces`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optin: want }) }).catch(() => null);
    if (res && res.ok) return;
    optinSwitch.checked = !want;
    optinStatus.textContent = "Couldn’t save your choice. Try again.";
  });
}

setUpOptin();
