import { expect, test } from "./test";

for (const turn of ["first", "second"]) {
  test(`a test starts with no windows left open by the one before it (${turn})`, async ({ browser }) => {
    expect(browser.contexts()).toHaveLength(0);
    const context = await browser.newContext();
    await context.newPage();
    expect(browser.contexts()).toHaveLength(1);
  });
}
