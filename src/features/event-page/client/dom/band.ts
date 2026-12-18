import { SHORT_SCREEN } from "../../short-screen";
import { isBandCompact } from "../_band";

export function setUpBand(band: HTMLElement): void {
  const shortScreen = matchMedia(SHORT_SCREEN);
  function sync(): void {
    const isCompact = band.classList.contains("compact");
    band.classList.toggle("compact", isBandCompact({ isCompact, scrolledPx: scrollY, isShortScreen: shortScreen.matches }));
  }
  addEventListener("scroll", sync, { passive: true });
  shortScreen.addEventListener("change", sync);
  sync();
}
