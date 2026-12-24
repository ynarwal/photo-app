import { expect, test, type Page } from "./test";
import { hostEvent } from "./host-event";
import { sheetProblems } from "./sheet-layout";
import { runSql } from "./worker";

const SCREENS = {
  "a phone": { width: 360, height: 740 },
  "the narrowest phone": { width: 320, height: 568 },
  "a phone on its side": { width: 844, height: 340 },
  "a computer": { width: 1280, height: 800 },
};
const LONG_ADDRESS = "a.rather.long.address.for.a.guest@example-company.co.uk";
const LONG_CHALLENGE = "A selfie with somebody you have only met today, at the bar";

// Everything on, so the sheets hold as much as they ever do.
const FULL = "welcome_note = 'So happy you are here', invite_only = 1, password_hash = 'h', password_salt = 's', reveal_mode = 'at', reveal_at = 4102444800000";

function fillSheets(id: number) {
  runSql(`INSERT INTO invites (event_id, email, token, created_at) VALUES (${id}, '${LONG_ADDRESS}', 'invite-${id}', 1)`);
  runSql(`INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (${id}, 'The first dance', 1, 1), (${id}, '${LONG_CHALLENGE}', 1, 2)`);
}

// Opens every sheet it finds on the page, so one added later is checked too.
async function checkSheets(page: Page, sheets: string, atLeast: number) {
  const ids = await page.locator(sheets).evaluateAll((found) => found.map((sheet) => sheet.id));
  expect(ids.length).toBeGreaterThanOrEqual(atLeast);
  for (const id of ids) {
    await test.step(id, async () => {
      const sheet = page.locator(`dialog#${id}`);
      await sheet.evaluate((dialog: HTMLDialogElement) => {
        document.querySelector<HTMLElement>(`[data-sheet="${dialog.id}"]`)?.click();
        if (!dialog.open) dialog.showModal();
      });
      await expect(sheet).toBeVisible();
      expect.soft(await sheet.evaluate(sheetProblems), `#${id} on ${new URL(page.url()).pathname}`).toEqual([]);
      await sheet.evaluate((dialog: HTMLDialogElement) => dialog.close());
      await page.waitForFunction(() => !history.state?.sheet);
    });
  }
}

for (const [screen, viewport] of Object.entries(SCREENS)) {
  for (const [plan, settings] of Object.entries({ paid: FULL, free: "plan = 'free'" })) {
    test(`every sheet in Edit event is laid out well on ${screen}, on a ${plan} event`, async ({ browser }) => {
      const { host, id, path } = await hostEvent(browser, { name: "Layout", photos: 3, settings, viewport });
      if (plan === "paid") fillSheets(id);
      await host.goto(path);
      await host.getByRole("button", { name: "Edit event" }).click();
      await expect(host.getByRole("button", { name: "Done" })).toBeVisible();
      await checkSheets(host, "#edit-event dialog.sheet", 8);
    });

    test(`every sheet on the host's Share, Look and Settings pages is laid out well on ${screen}, on a ${plan} event`, async ({ browser }) => {
      const { host, id } = await hostEvent(browser, { name: "Layout", photos: 3, settings, viewport });
      if (plan === "paid") fillSheets(id);
      for (const [page, atLeast] of [["", 2], ["/guest-page", 8], ["/settings", 8]] as const) {
        await host.goto(`/host/events/${id}${page}`);
        await checkSheets(host, "dialog.sheet", atLeast);
      }
    });
  }
}

test("the layout check notices each fault it looks for", async ({ page }) => {
  const problemsIn = async (body: string) => {
    await page.setContent(`<style>* { box-sizing: border-box; } dialog { width: 340px; padding: 20px; } label, input[type=text], textarea { display: block; } button { width: 100%; height: 44px; }</style><dialog>${body}</dialog>`);
    return page.locator("dialog").evaluate((dialog: HTMLDialogElement) => dialog.showModal()).then(() => page.locator("dialog").evaluate(sheetProblems));
  };
  const FIELD = '<label for="a">Name</label><input type="text" id="a" name="a" style="width: 100%">';
  expect(await problemsIn(`${FIELD}<button>Save</button>`)).toEqual([]);
  expect((await problemsIn('<label for="a">Name</label><textarea id="a" name="a" style="width: 200px"></textarea>')).join()).toContain("doesn't fill the sheet");
  expect((await problemsIn('<label>Name <textarea name="a" style="width: 100%; margin-top: -20px"></textarea></label>')).join()).toContain("isn't above");
  expect((await problemsIn(`${FIELD}<button style="margin-top: -20px">Save</button>`)).join()).toContain("overlaps");
  expect((await problemsIn('<button style="width: 310px">Save</button>')).join()).toContain("sticks into the sheet's margin");
  expect((await problemsIn('<form><button style="width: 120px; height: 52px">Save</button></form>')).join()).toContain("doesn't fill its form");
  expect((await problemsIn('<button>Save</button><p style="margin: 0">You can change it later.</p>')).join()).toContain("touch");
  expect((await problemsIn('<p style="width: 500px">Wide</p>')).join()).toContain("sideways");
  expect((await problemsIn('<input type="radio" name="b" style="appearance: none; width: 20px; height: 20px">')).join()).toContain("looks the same chosen or not");
  expect((await problemsIn('<div style="position: absolute; inset: 0; z-index: 1"></div><button>Save</button>')).join()).toContain("can't be reached");
});
