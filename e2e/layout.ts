import { expect, type Page } from "@playwright/test";

const TOLERANCE = 1;

export async function expectInsideContainer(page: Page) {
  const problems = await page.evaluate((tolerance) => {
    const found: string[] = [];
    for (const form of document.querySelectorAll("form")) {
      const card = form.closest(".card") ?? form.parentElement;
      if (!card) continue;
      const cardBox = card.getBoundingClientRect();
      const inputWidths = new Set<number>();
      for (const el of form.querySelectorAll("input, select, textarea, button")) {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        if (box.left < cardBox.left - tolerance || box.right > cardBox.right + tolerance) {
          found.push(`${el.tagName.toLowerCase()}#${el.id || (el as HTMLInputElement).name} sticks out of its card`);
        }
        if (el.tagName === "INPUT" && !["hidden", "checkbox", "radio"].includes((el as HTMLInputElement).type)) {
          inputWidths.add(Math.round(box.width));
        }
      }
      if (inputWidths.size > 1) {
        const widths = [...inputWidths];
        if (Math.max(...widths) - Math.min(...widths) > tolerance) {
          found.push(`inputs in one form differ in width (${widths.join(", ")})`);
        }
      }
    }
    return found;
  }, TOLERANCE);
  expect(problems).toEqual([]);
}

export async function saveScreenshot(page: Page, name: string, scheme: "light" | "dark") {
  await page.screenshot({ path: `test-results/screenshots/${name}-${scheme}.png`, fullPage: true });
}
