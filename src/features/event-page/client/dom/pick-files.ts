import { byId } from "../../../../client/dom/find";
import { showToast } from "../../../../client/dom/toast";
import { LOW_BATTERY_MESSAGE, readBattery, shouldWarnLowBattery } from "../_battery";
import { createStorageKeeper } from "../_keep-storage";
import { newFiles } from "../_picked-files";

const FLASH_MS = 120;

type PickHost = {
  pick: HTMLInputElement;
  hasReducedMotion(): boolean;
  waitingFiles(): File[];
  add(files: File[], album: string): void;
};

async function warnIfBatteryLow(fileCount: number): Promise<void> {
  const battery = await readBattery(navigator);
  if (shouldWarnLowBattery(battery, fileCount)) showToast(LOW_BATTERY_MESSAGE);
}

// Hands the queue each batch the guest picks, without files it already has, and flashes like a camera.
export function setUpPickFiles({ pick, hasReducedMotion, waitingFiles, add }: PickHost): void {
  const flash = byId("flash");
  const keepStorage = createStorageKeeper(navigator.storage);
  pick.addEventListener("change", () => {
    const files = newFiles(pick.files ?? [], waitingFiles());
    if (files.length && !hasReducedMotion()) {
      flash.classList.add("on");
      setTimeout(() => flash.classList.remove("on"), FLASH_MS);
    }
    void warnIfBatteryLow(files.length);
    if (files.length) keepStorage();
    add(files, pick.dataset.album ?? document.body.dataset.uploadAlbum ?? "");
    pick.value = "";
  });
}
