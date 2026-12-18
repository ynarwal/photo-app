import { byId, find } from "../../../../client/dom/find";
import { shiftHours } from "../_hours";

export function setUpHoursChart(): void {
  const readout = byId("hour-readout");
  const bars = [...document.querySelectorAll<SVGElement>(".hours .bar")];
  const fills = [...document.querySelectorAll<SVGElement>(".hours .fill")];
  const localHours = shiftHours(bars.map((bar) => Number(bar.dataset.utcCount)), -new Date().getTimezoneOffset());
  const maxCount = Math.max(1, ...localHours);
  localHours.forEach((n, hour) => {
    const height = Math.round((n / maxCount) * 40);
    fills[hour]!.setAttribute("y", String(40 - height));
    fills[hour]!.setAttribute("height", String(height));
    const label = `${String(hour).padStart(2, "0")}:00: ${n === 1 ? "1 photo" : `${n} photos`}`;
    bars[hour]!.dataset.label = label;
    find(bars[hour]!, "title", SVGTitleElement).textContent = label;
  });
  fills[new Date().getHours()]?.classList.add("now");
  for (const bar of bars) {
    const show = () => { readout.textContent = bar.dataset.label ?? ""; };
    bar.addEventListener("mouseenter", show);
    bar.addEventListener("focus", show);
  }
  const chartSvg = find(document, "svg.hours", SVGElement);
  chartSvg.addEventListener("click", (e) => {
    const box = chartSvg.getBoundingClientRect();
    const share = (e.clientX - box.left) / box.width;
    const hour = Math.min(bars.length - 1, Math.max(0, Math.floor(share * bars.length)));
    readout.textContent = bars[hour]!.dataset.label ?? "";
  });
}
