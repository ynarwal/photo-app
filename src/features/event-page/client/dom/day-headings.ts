import { dayLabel } from "../../../../core/comment-format";
import { dayDividers, photosPerDay } from "../_new-photo-check";

type DayHeadings = { grid: HTMLElement; figures: HTMLElement[]; sort: string; isHidden: boolean };

export function renderDayHeadings({ grid, figures, sort, isHidden }: DayHeadings): void {
  for (const old of grid.querySelectorAll(".day-divider")) old.remove();
  const dated = figures.flatMap((figure) => {
    const at = figure.querySelector<HTMLElement>("button.open")?.dataset.at;
    return at ? [{ figure, day: dayLabel(Number(at)) }] : [];
  });
  const days = dated.map(({ day }) => day);
  const labels = dayDividers(sort, days);
  const counts = photosPerDay(days);
  for (const [i, { figure }] of dated.entries()) {
    const label = labels[i];
    if (!label) continue;
    const heading = document.createElement("h2");
    heading.className = "day-divider";
    heading.textContent = label;
    heading.dataset.count = String(counts.get(label));
    heading.hidden = isHidden;
    figure.before(heading);
  }
}
