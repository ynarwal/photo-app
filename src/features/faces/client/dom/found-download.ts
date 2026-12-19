// The "Photos I'm in" tab's download button, which posts the found photos' ids for one zip.

import { byId } from "../../../../client/dom/find";
import { downloadLabel } from "../_photos-im-in";

const form = byId("found-download", HTMLFormElement);
const idsInput = byId("found-ids", HTMLInputElement);
const button = byId("found-download-button", HTMLButtonElement);

// With no photos found, there is no button.
export function showDownload(ids: readonly string[], isChecking: boolean): void {
  idsInput.value = ids.join(",");
  button.textContent = downloadLabel(ids.length, isChecking);
  form.hidden = ids.length === 0;
}

export function onDownload(listener: () => void): void {
  form.addEventListener("submit", listener);
}
