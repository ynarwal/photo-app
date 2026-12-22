import { find } from "../../../client/dom/find";
import { parseNext, parseSignInOptions, signInRequest } from "./_passkey";
import { hasPasskeys, postJson, text, tryPasskey } from "./dom/passkeys";

const form = find(document, "form.passkey-sign-in", HTMLFormElement);
const button = find(form, "button", HTMLButtonElement);
const error = find(form, ".field-error");

async function signIn(): Promise<void> {
  const options = parseSignInOptions(await postJson("/login/passkey/options"));
  const credential = await navigator.credentials.get({ publicKey: signInRequest(options) });
  if (!(credential instanceof PublicKeyCredential)) return;
  const { response } = credential;
  if (!(response instanceof AuthenticatorAssertionResponse)) return;
  const nextInput = form.parentElement?.querySelector<HTMLInputElement>('input[name="next"]');
  const answer = await postJson("/login/passkey", {
    credentialId: text(credential.rawId),
    clientDataJson: text(response.clientDataJSON),
    authenticatorData: text(response.authenticatorData),
    signature: text(response.signature),
    next: nextInput?.value ?? "",
  });
  location.href = parseNext(answer);
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  void tryPasskey(button, error, "We couldn’t sign you in with a passkey. Try again, or use your email.", signIn);
});
form.hidden = !hasPasskeys(form.dataset.neverOn);
