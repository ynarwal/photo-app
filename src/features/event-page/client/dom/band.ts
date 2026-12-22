import { SHORT_SCREEN } from "../../short-screen";
import { isBandCompact } from "../_band";

export function setUpBand(band: HTMLElement): void {
  const shortScreen = matchMedia(SHORT_SCREEN);
  function sync(): void {
    const isCompact = band.classList.contains("compact");
    const shouldBeCompact = isBandCompact({ isCompact, scrolledPx: scrollY, isShortScreen: shortScreen.matches });
    if (shouldBeCompact === isCompact) return;
    const heightBefore = band.getBoundingClientRect().height;
    band.classList.toggle("compact", shouldBeCompact);
    // The page keeps the height the header gives up, so the photos under it don't jump.
    const heightGivenUp = heightBefore - band.getBoundingClientRect().height;
    band.style.marginBottom = shouldBeCompact ? `${heightGivenUp}px` : "";
  }
  addEventListener("scroll", sync, { passive: true });
  shortScreen.addEventListener("change", sync);
  sync();
}
