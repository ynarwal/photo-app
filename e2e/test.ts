import { expect, test as base, type Browser, type BrowserContext } from "@playwright/test";

// Browser noise that is not a script bug: the network layer reports every 4xx as a console error.
const FAILED_RESOURCE = /^Failed to load resource/;

type Options = {
  // A test that triggers an error on purpose matches it here: `test.use({ expectedBrowserErrors: /boom|bang/ })`. One regex, because Playwright reads a two-item array as [value, options].
  expectedBrowserErrors: RegExp;
};

type Fixtures = { failOnBrowserErrors: void };

export const test = base.extend<Options & Fixtures>({
  expectedBrowserErrors: [/(?!)/, { option: true }],

  failOnBrowserErrors: [
    async ({ browser, expectedBrowserErrors }, use) => {
      const errors: string[] = [];
      const watched = new WeakSet<BrowserContext>();
      const watch = (context: BrowserContext) => {
        if (watched.has(context)) return;
        watched.add(context);
        context.on("weberror", (webError) => errors.push(`pageerror: ${webError.error().message}`));
        context.on("console", (message) => {
          const isError = message.type() === "error";
          if (isError && !FAILED_RESOURCE.test(message.text())) errors.push(`console.error: ${message.text()}`);
        });
      };

      const originalNewContext = browser.newContext.bind(browser) as Browser["newContext"];
      browser.newContext = async (options) => {
        const context = await originalNewContext(options);
        watch(context);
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
export type { Browser, BrowserContext, Page } from "@playwright/test";
