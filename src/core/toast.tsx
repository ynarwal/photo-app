import { raw } from "./html";
import { CLOSE_ICON } from "../icons";

export function Toast() {
  return (
    <div id="toast" popover="manual">
      <p id="toast-message" role="status"></p>
      <button type="button" id="toast-dismiss" aria-label="Dismiss message">
        {raw(CLOSE_ICON)}
      </button>
    </div>
  );
}
