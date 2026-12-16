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

type StepBackState = { stepBackPending?: boolean };

// Closing the viewer or a sheet calls history.back(), which lands a moment later and cancels any navigation started before then.
function markStepBacks() {
  const state = window as unknown as StepBackState;
  // Looked up on each call, so a spec can slow down the real step back.
  history.back = () => {
    state.stepBackPending = true;
    History.prototype.back.call(history);
  };
  history.go = (delta) => {
    state.stepBackPending = true;
    History.prototype.go.call(history, delta);
  };
  window.addEventListener("popstate", () => {
    state.stepBackPending = false;
  });
}

function navigateAfterStepBack(page: Page) {
  const stepBackLanded = () => page.waitForFunction(() => !(window as unknown as StepBackState).stepBackPending);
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
        await context.addInitScript(markStepBacks);
      };

      const originalNewContext = browser.newContext.bind(browser) as Browser["newContext"];
      browser.newContext = async (options) => {
        const context = await originalNewContext(options);
        await watch(context);
        return context;
      };
      await use();
      browser.newContext = originalNewContext;

      const unexpected = errors.filter((error) => !expectedBrowserErrors.test(error));
      expect(unexpected, "the browser reported errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export type { Browser, BrowserContext, Locator, Page } from "@playwright/test";
