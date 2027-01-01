import { endDateRange } from "../_end-date-range";

function limitEndDate(form: HTMLFormElement): void {
  const date = form.querySelector<HTMLInputElement>('input[type="date"][name="date"]');
  const endDate = form.querySelector<HTMLInputElement>('input[type="date"][name="end_date"]');
  if (!date || !endDate) return;
  const range = endDateRange(date.value);
  if (range) {
    endDate.min = range.min;
    endDate.max = range.max;
  } else {
    endDate.removeAttribute("min");
    endDate.removeAttribute("max");
  }
}

// Keeps each "Ends on" picker to the days from the event date to 14 days after it, as the date changes.
export function limitEndDates(): void {
  for (const form of document.querySelectorAll("form")) limitEndDate(form);
  for (const type of ["input", "change"]) {
    document.addEventListener(type, (e) => {
      const isDate = e.target instanceof HTMLInputElement && e.target.name === "date";
      if (isDate && e.target.form) limitEndDate(e.target.form);
    });
  }
}
