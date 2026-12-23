import { expect, test as base, type Browser, type BrowserContext, type Page } from "@playwright/test";

// Browser noise that is not a script bug: the network layer reports every 4xx as a console error.
const FAILED_RESOURCE = /^Failed to load resource/;
// Chromium reports a skipped cross-page view transition as a page error that page code can't catch.
const SKIPPED_VIEW_TRANSITION = /^Transition was aborted because of invalid state\. ViewTransition opt-in disabled$/;

type Options = {
  // A test that triggers an error on purpose matches it here: `test.use({ expectedBrowserErrors: /boom|bang/ })`. One regex, because Playwright reads a two-item array as [value, options].
  expectedBrowserErrors: RegExp;
};

type Fixtures = { failOnBrowserErrors: void };

// Closing the viewer or a sheet calls history.back() soon after, and it lands a moment later, cancelling any navigation started before then.
const DIALOG_CLOSE_SETTLE_MS = 100;

type HistoryWatch = { isHistorySettled?: () => boolean };

function watchHistory(dialogCloseSettleMs: number) {
  // Taken before page.clock can fake it.
  const now = performance.now.bind(performance);
  let isStepBackPending = false;
  let lastDialogClose: number | null = null;
  const markDialogClose = () => {
    lastDialogClose = now();
  };
  // Looked up on each call, so a spec can slow down the real step back.
  history.back = () => {
    isStepBackPending = true;
    History.prototype.back.call(history);
  };
  history.go = (delta) => {
    isStepBackPending = true;
    History.prototype.go.call(history, delta);
  };
  window.addEventListener("popstate", () => {
    isStepBackPending = false;
  });
  const close = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.close = function (returnValue) {
    if (this.open) markDialogClose();
    close.call(this, returnValue);
  };
  // Escape and method="dialog" forms close a dialog without calling close().
  window.addEventListener("close", markDialogClose, true);
  (window as unknown as HistoryWatch).isHistorySettled = () => {
    const isDialogSettled = lastDialogClose === null || now() - lastDialogClose >= dialogCloseSettleMs;
    return isDialogSettled && !isStepBackPending;
  };
}

function navigateAfterStepBack(page: Page) {
  const stepBackLanded = () =>
    page.waitForFunction(() => {
      const isHistorySettled = (window as unknown as HistoryWatch).isHistorySettled;
      return !isHistorySettled || isHistorySettled();
    });
  const goto = page.goto.bind(page);
  const reload = page.reload.bind(page);
  const goBack = page.goBack.bind(page);
  page.goto = async (url, options) => {
    await stepBackLanded();
    return goto(url, options);
  };
  page.reload = async (options) => {
    await stepBackLanded();
    return reload(options);
  };
  page.goBack = async (options) => {
    await stepBackLanded();
    return goBack(options);
  };
}

export const test = base.extend<Options & Fixtures>({
  expectedBrowserErrors: [/(?!)/, { option: true }],

  failOnBrowserErrors: [
    async ({ browser, expectedBrowserErrors }, use) => {
      const errors: string[] = [];
      const watched = new WeakSet<BrowserContext>();
      const opened: BrowserContext[] = [];
      const watch = async (context: BrowserContext) => {
        if (watched.has(context)) return;
        watched.add(context);
        context.on("weberror", (webError) => {
          const message = webError.error().message;
          if (!SKIPPED_VIEW_TRANSITION.test(message)) errors.push(`pageerror: ${message}`);
        });
        context.on("console", (message) => {
          const isError = message.type() === "error";
          if (isError && !FAILED_RESOURCE.test(message.text())) errors.push(`console.error: ${message.text()}`);
        });
        context.on("page", navigateAfterStepBack);
        await context.addInitScript(watchHistory, DIALOG_CLOSE_SETTLE_MS);
      };

      const originalNewContext = browser.newContext.bind(browser) as Browser["newContext"];
      browser.newContext = async (options) => {
        const context = await originalNewContext(options);
        opened.push(context);
        await watch(context);
        return context;
      };
      await use();
      browser.newContext = originalNewContext;

      const unexpected = errors.filter((error) => !expectedBrowserErrors.test(error));
      // The browser is shared by every test in a run, so windows left open pile up until it runs out of memory.
      await Promise.all(opened.map((context) => context.close()));
      expect(unexpected, "the browser reported errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export { devices } from "@playwright/test";
export type { Browser, BrowserContext, CDPSession, Download, Locator, Page, Request, Route } from "@playwright/test";
