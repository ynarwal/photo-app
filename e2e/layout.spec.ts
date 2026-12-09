import { expect, test } from "@playwright/test";
import { expectInsideContainer } from "./layout";

test("expectInsideContainer passes when inputs fit the card", async ({ page }) => {
  await page.setContent(
    `<style>.card{width:200px;padding:8px}</style><div class="card"><form><input style="width:100%;box-sizing:border-box"><input style="width:100%;box-sizing:border-box"><button>Go</button></form></div>`,
  );
  await expectInsideContainer(page);
});

test("expectInsideContainer fails when an input is wider than its card", async ({ page }) => {
  await page.setContent(
    `<style>.card{width:200px;padding:8px}</style><div class="card"><form><input style="width:400px"></form></div>`,
  );
  await expect(expectInsideContainer(page)).rejects.toThrow();
});

test("expectInsideContainer fails when inputs differ in width", async ({ page }) => {
  await page.setContent(`<div class="card"><form><input style="width:100px"><input style="width:120px"></form></div>`);
  await expect(expectInsideContainer(page)).rejects.toThrow();
});
