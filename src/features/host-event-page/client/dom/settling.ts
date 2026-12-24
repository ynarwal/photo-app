const settling = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
let focusedForHost: HTMLElement | null = null;
let focusTimer: ReturnType<typeof setTimeout> | undefined;

// Their buttons fade back in and ignore taps until the host has had time to see what is there now.
export function letSettle(rows: HTMLElement[], ms: number): void {
  for (const row of rows) delete row.dataset.settling;
  // Read, so a row that moves again starts its fade again.
  void document.body.offsetWidth;
  for (const row of rows) {
    clearTimeout(settling.get(row));
    row.style.setProperty("--settle", `${ms}ms`);
    row.dataset.settling = "";
    settling.set(row, setTimeout(() => {
      delete row.dataset.settling;
      settling.delete(row);
    }, ms));
  }
}

// A row that got the focus without moving still takes a tap, but not the second Enter of two.
export function ignoreKeysOn(row: HTMLElement, ms: number): void {
  clearTimeout(focusTimer);
  focusedForHost = row;
  focusTimer = setTimeout(() => { focusedForHost = null; }, ms);
}

export function setUpSettling(): void {
  document.addEventListener("click", (e) => {
    const button = e.target instanceof Element ? e.target.closest("button") : null;
    if (!button) return;
    const isSettling = button.closest("[data-settling]") !== null && !button.classList.contains("view-pending");
    const isSecondEnter = e.detail === 0 && focusedForHost?.contains(button) === true;
    if (!isSettling && !isSecondEnter) return;
    e.preventDefault();
    e.stopPropagation();
  }, { capture: true });
}
