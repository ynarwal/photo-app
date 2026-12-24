// Runs inside the page, so it can use nothing from outside itself. Returns what is wrong with an open sheet, in words, or nothing.
export function sheetProblems(sheet: HTMLDialogElement): string[] {
  const SLACK_PX = 2;
  const CHOICE_INDENT_PX = 32;
  const TOUCHING_PX = 4;
  const LARGE_BUTTON_PX = 48;
  const problems: string[] = [];
  const still = document.createElement("style");
  still.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; }";
  document.head.append(still);

  for (const extra of sheet.querySelectorAll<HTMLElement>("form [hidden]")) {
    if (extra.querySelector("input, textarea, select")) extra.hidden = false;
  }

  const isShown = (element: Element) => element.checkVisibility({ visibilityProperty: true }) && element.getBoundingClientRect().width > 1;
  const nameOf = (element: Element) => {
    const label = element.getAttribute("aria-label") ?? element.getAttribute("name") ?? element.textContent?.trim().slice(0, 30);
    return `${element.tagName.toLowerCase()} "${label}"`;
  };
  const sameRow = (a: DOMRect, b: DOMRect) => a.top < b.bottom - SLACK_PX && b.top < a.bottom - SLACK_PX;
  const sameColumn = (a: DOMRect, b: DOMRect) => a.left < b.right - SLACK_PX && b.left < a.right - SLACK_PX;

  const box = sheet.getBoundingClientRect();
  const style = getComputedStyle(sheet);
  const left = box.left + sheet.clientLeft + parseFloat(style.paddingLeft);
  const right = box.left + sheet.clientLeft + sheet.clientWidth - parseFloat(style.paddingRight);
  const controls = [...sheet.querySelectorAll<HTMLElement>("button, a[href], input:not([type=hidden]), textarea, select")].filter(isShown);

  const scrollsSideways = (element: Element) => {
    for (let parent = element.parentElement; parent && parent !== sheet; parent = parent.parentElement) {
      if (/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowX)) return true;
    }
    return false;
  };
  if (box.left < -SLACK_PX || box.right > innerWidth + SLACK_PX) problems.push("the sheet is wider than the screen");
  if (sheet.scrollWidth > sheet.clientWidth + 1) problems.push("the sheet scrolls sideways");
  for (const element of [...sheet.querySelectorAll("*")].filter(isShown)) {
    const { left: from, right: to } = element.getBoundingClientRect();
    const sticksOut = from < box.left - SLACK_PX || to > box.right + SLACK_PX;
    if (sticksOut && !scrollsSideways(element)) problems.push(`${nameOf(element)} sticks out sideways`);
  }

  // A link's box may reach into the margin for its hover fill, and the corner X sits there on purpose.
  for (const control of controls.filter((one) => !one.matches("a, .sheet-x") && !scrollsSideways(one))) {
    const { left: from, right: to } = control.getBoundingClientRect();
    if (from < left - SLACK_PX || to > right + SLACK_PX) problems.push(`${nameOf(control)} sticks into the sheet's margin`);
  }

  for (const button of controls.filter((control) => control.matches("form > button") && control.offsetHeight >= LARGE_BUTTON_PX)) {
    const rect = button.getBoundingClientRect();
    const isAloneInRow = controls.filter((other) => sameRow(rect, other.getBoundingClientRect())).length === 1;
    const room = button.parentElement?.getBoundingClientRect().width ?? 0;
    if (isAloneInRow && rect.width < room - SLACK_PX) problems.push(`${nameOf(button)} doesn't fill its form: ${Math.round(rect.width)}px of ${Math.round(room)}px`);
  }

  for (const words of [...sheet.querySelectorAll("p")].filter((one) => isShown(one) && one.textContent?.trim())) {
    const rect = words.getBoundingClientRect();
    const above = controls.find((control) => {
      const box = control.getBoundingClientRect();
      return sameColumn(rect, box) && Math.abs(rect.top - box.bottom) < TOUCHING_PX;
    });
    if (above) problems.push(`the words "${words.textContent?.trim().slice(0, 30)}" touch ${nameOf(above)}`);
  }

  const isTyped = (element: Element) => element.matches("textarea, select, input:not([type=checkbox], [type=radio], [type=hidden])");
  for (const field of controls.filter(isTyped)) {
    const rect = field.getBoundingClientRect();
    const row = controls.map((control) => control.getBoundingClientRect()).filter((other) => sameRow(rect, other));
    const from = Math.min(...row.map((other) => other.left));
    const to = Math.max(...row.map((other) => other.right));
    // A field under a radio choice lines up with the choice's words, past its circle.
    const belongsToChoice = field.closest("fieldset")?.querySelector("input[type=radio]") != null;
    const start = left + (belongsToChoice ? CHOICE_INDENT_PX : 0);
    if (from > start + SLACK_PX || to < right - SLACK_PX) problems.push(`${nameOf(field)} doesn't fill the sheet: ${Math.round(to - from)}px of ${Math.round(right - left)}px`);

    const labels = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement ? [...(field.labels ?? [])] : [];
    for (const label of labels.filter(isShown)) {
      const words = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      while (words.nextNode()) {
        const isInField = field.contains(words.currentNode);
        if (isInField || !words.currentNode.textContent?.trim()) continue;
        const text = document.createRange();
        text.selectNodeContents(words.currentNode);
        const isAbove = text.getBoundingClientRect().bottom <= rect.top + SLACK_PX;
        if (!isAbove) problems.push(`the label "${words.currentNode.textContent.trim()}" isn't above ${nameOf(field)}`);
      }
    }
  }

  controls.forEach((control, index) => {
    for (const other of controls.slice(index + 1)) {
      if (control.contains(other) || other.contains(control)) continue;
      const a = control.getBoundingClientRect();
      const b = other.getBoundingClientRect();
      if (sameRow(a, b) && sameColumn(a, b)) problems.push(`${nameOf(control)} overlaps ${nameOf(other)}`);
    }
  });

  const lookOf = (input: HTMLInputElement) =>
    [null, "::before", "::after"].map((part) => {
      const { backgroundColor, backgroundImage, borderColor, borderWidth, boxShadow, transform, translate, left: x, opacity, content } = getComputedStyle(input, part);
      return [backgroundColor, backgroundImage, borderColor, borderWidth, boxShadow, transform, translate, x, opacity, content].join();
    });
  for (const input of controls.filter((control): control is HTMLInputElement => control instanceof HTMLInputElement && /radio|checkbox/.test(control.type))) {
    if (getComputedStyle(input).appearance !== "none") continue;
    const group = [...sheet.querySelectorAll<HTMLInputElement>("input")].filter((one) => one.name === input.name && one.form === input.form);
    const saved = group.map((one) => one.checked);
    input.checked = true;
    const chosen = lookOf(input).join();
    input.checked = false;
    const notChosen = lookOf(input).join();
    group.forEach((one, index) => (one.checked = saved[index] ?? false));
    if (chosen === notChosen) problems.push(`${nameOf(input)} looks the same chosen or not`);
  }

  for (const button of controls.filter((control) => control.matches("button:enabled"))) {
    button.scrollIntoView({ block: "nearest" });
    const { left: x, top: y, width, height } = button.getBoundingClientRect();
    const hit = document.elementFromPoint(x + width / 2, y + height / 2);
    if (!hit || !button.contains(hit)) problems.push(`${nameOf(button)} can't be reached by scrolling`);
  }
  still.remove();
  return problems;
}
