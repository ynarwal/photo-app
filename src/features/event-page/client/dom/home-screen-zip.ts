import { hideToast, showError } from "../../../../client/dom/toast";
import { askedZip, type AskedZip } from "../_home-screen-zip";

const CANT_START = "Couldn’t start the download. Try again.";

async function openZip(token: string, { photoIds }: AskedZip): Promise<void> {
  const body = new FormData();
  if (photoIds !== null) body.set("ids", photoIds);
  const response = await fetch(`/e/${token}/zip-link`, { method: "POST", body }).catch(() => null);
  if (!response?.ok) {
    showError(CANT_START);
    return;
  }
  hideToast(CANT_START);
  location.href = await response.text();
}

// A Home Screen app on an iPhone shows a zip from the event's own address in place of the app, with no way back.
// It opens an address outside the event in a browser sheet with a Done button.
export function openZipsOutsideApp(token: string): void {
  const isIphoneApp = "standalone" in navigator && navigator.standalone === true;
  if (!isIphoneApp) return;
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const zip = link && askedZip(link.href, token);
    if (!zip || event.defaultPrevented) return;
    event.preventDefault();
    void openZip(token, zip);
  });
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const zip = askedZip(form.action, token, String(new FormData(form).get("ids") ?? ""));
    if (!zip) return;
    event.preventDefault();
    void openZip(token, zip);
  });
}
