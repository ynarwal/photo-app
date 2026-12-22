import { byId } from "../../../client/dom/find";
import { codeInLink } from "./_code-in-link";

const status = byId("copy-status");

function copy(code: string): Promise<boolean> {
  return navigator.clipboard.writeText(code).then(() => true, () => false);
}

async function showCode(code: string): Promise<void> {
  const digits = byId("login-code");
  const button = byId("copy-code", HTMLButtonElement);
  digits.textContent = code;
  digits.hidden = false;
  button.hidden = false;
  status.textContent = "";
  button.addEventListener("click", async () => {
    status.textContent = (await copy(code)) ? "Copied" : "Couldn’t copy the code. Select it and copy it yourself.";
  });
  // Some browsers copy only after a tap, so a refusal here just leaves the button to press.
  if (await copy(code)) status.textContent = "Copied";
}

const code = codeInLink(location.hash);
if (code) void showCode(code);
