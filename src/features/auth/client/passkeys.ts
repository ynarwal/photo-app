import { byId, find } from "../../../client/dom/find";
import { addRequest, algorithmName, parseAddOptions } from "./_passkey";
import { hasPasskeys, postJson, text, tryPasskey } from "./dom/passkeys";

const sheet = byId("passkeys-sheet", HTMLDialogElement);
const addButton = byId("passkey-add", HTMLButtonElement);
const error = byId("passkey-error");
const removeInput = find(byId("passkey-remove-sheet"), 'input[name="passkey"]', HTMLInputElement);

async function add(): Promise<void> {
  const options = parseAddOptions(await postJson("/host/passkeys/options"));
  const credential = await navigator.credentials.create({ publicKey: addRequest(options) });
  if (!(credential instanceof PublicKeyCredential)) return;
  const { response } = credential;
  if (!(response instanceof AuthenticatorAttestationResponse)) return;
  const publicKey = response.getPublicKey();
  const algorithm = algorithmName(response.getPublicKeyAlgorithm());
  if (!publicKey || !algorithm) throw new Error("the passkey's key is in a form this browser can't read");
  await postJson("/host/passkeys", {
    clientDataJson: text(response.clientDataJSON),
    authenticatorData: text(response.getAuthenticatorData()),
    publicKey: text(publicKey),
    algorithm,
  });
  location.reload();
}

addButton.addEventListener("click", () => tryPasskey(addButton, error, "We couldn’t add the passkey. Please try again.", add));

for (const button of sheet.querySelectorAll<HTMLElement>("[data-passkey]")) {
  button.addEventListener("click", () => {
    removeInput.value = button.dataset.passkey ?? "";
  });
}

if (hasPasskeys(sheet.dataset.neverOn)) {
  addButton.hidden = false;
  byId("passkeys-open").hidden = false;
}
