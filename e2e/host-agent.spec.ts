import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { goToHostPage } from "./host-pages";
import type { AgentReply, AgentRequest, PlannedCall, Step } from "../src/features/host-agent/protocol";
import { ASSISTANT_SERVER, ASSISTANT_URL, runSql } from "./worker";

test.use({ baseURL: ASSISTANT_URL });

const RUN = randomBytes(3).toString("hex");

async function signedInHost(browser: Browser, name: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${name}-${RUN}@example.com', ${Date.now() + 3600_000})`, ASSISTANT_SERVER);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: ASSISTANT_URL }]);
  return context.newPage();
}

function says(text: string, steps: Step[] = []): AgentReply {
  const callId = randomBytes(4).toString("hex");
  const planned: PlannedCall[] = steps.length > 0 ? [{ callId, steps }] : [];
  return { turn: { role: "assistant", text, calls: planned.map(() => ({ id: callId, name: "a_tool", arguments: "{}" })) }, planned };
}

// Workers AI has no local version, so this stands in for the agent's answers. Everything the answers do is real.
async function answerWith(host: Page, replies: ((path: string) => AgentReply)[]): Promise<AgentRequest[]> {
  const requests: AgentRequest[] = [];
  await host.route(/\/host\/(events\/\d+\/)?agent$/, async (route) => {
    requests.push(route.request().postDataJSON());
    const reply = replies[requests.length - 1];
    if (!reply) throw new Error("The assistant was asked more often than the test expected");
    await route.fulfill({ json: reply(new URL(route.request().url()).pathname.replace(/\/agent$/, "")) });
  });
  return requests;
}

function save(label: string, path: string, fields: Record<string, string>, question: string | null = null): Step {
  return { kind: "save", label, path, fields, localTime: null, question };
}

async function askFor(host: Page, text: string) {
  await host.locator("#assistant textarea").fill(text);
  await host.getByRole("button", { name: "Ask", exact: true }).click();
}

const lastResult = (request: AgentRequest | undefined) => request?.turns.at(-1)?.text;
const settingValue = (host: Page, sheet: string) => host.locator(`[data-sheet="${sheet}"] .value`);

// The assistant lives on Share, so a setting it changes is read from the Settings page in another tab.
async function expectSetting(host: Page, sheet: string, value: string) {
  const settings = await host.context().newPage();
  await settings.goto(`${new URL(host.url()).pathname}/settings`);
  await expect(settingValue(settings, sheet)).toHaveText(value);
  await settings.close();
}

test("a host describes an event, and the assistant creates it and carries on there", async ({ browser }) => {
  const host = await signedInHost(browser, "agent-new");
  const name = `John and Tom ${RUN}`;
  const requests = await answerWith(host, [
    () => says("", [{ kind: "create", label: `Create ${name}`, path: "/host", fields: { name, date: "2027-03-14", mode: "everyone" } }]),
    (event) => says("", [save("Add the challenge The first dance", `${event}/challenges`, { name: "The first dance" })]),
    () => says("Your event is ready."),
  ]);

  await host.goto("/host");
  await askFor(host, "Garden wedding for Emma and Tom on 14 March, with a challenge for the first dance");

  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(host.locator("#assistant-log .asked")).toHaveText("Garden wedding for Emma and Tom on 14 March, with a challenge for the first dance");
  await expect(host.locator('#assistant-log .step[data-state="done"]')).toHaveText("Add the challenge The first dance");
  await expect(host.locator("#assistant-log .reply")).toHaveText("Your event is ready.");
  await goToHostPage(host, "Look");
  await expect(settingValue(host, "challenges-sheet")).toHaveText("1");
  expect(lastResult(requests[1])).toBe(`Done: Create ${name}.`);
  expect(lastResult(requests[2])).toBe("Done: Add the challenge The first dance.");
});

test.describe("when the browser refuses to save anything", () => {
  // The script that fades between host pages also asks for this storage, and does without.
  test.use({ expectedBrowserErrors: /operation is insecure/ });

  test("the assistant still opens the event it created", async ({ browser }) => {
    const host = await signedInHost(browser, "agent-blocked");
    await host.addInitScript(() => {
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new DOMException("The operation is insecure.", "SecurityError");
        },
      });
    });
    const name = `Blocked ${RUN}`;
    await answerWith(host, [() => says("", [{ kind: "create", label: `Create ${name}`, path: "/host", fields: { name, date: "2027-03-14", mode: "everyone" } }])]);
    await host.goto("/host");
    await askFor(host, "A party on 14 March");
    await expect(host).toHaveURL(/\/host\/events\/\d+$/);
    await expect(host.getByRole("heading", { level: 1, name })).toBeVisible();
  });
});

test("a change that needs the host's yes waits for it, and is not made on a no", async ({ browser }) => {
  const host = await signedInHost(browser, "agent-question");
  const justMe = (event: string) => says("", [save("Let only you add photos", `${event}/just-me`, { just_me: "1" }, "Guests won’t be able to add photos. Turn this on?")]);
  const requests = await answerWith(host, [justMe, () => says("I left it as it was."), justMe, () => says("Only you can add photos now.")]);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Question party ${RUN}`);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  await askFor(host, "Only I should add photos");
  await expect(host.getByText("Guests won’t be able to add photos. Turn this on?")).toBeVisible();
  await expectSetting(host, "just-me-sheet", "Off");
  await host.getByRole("button", { name: "Not now" }).click();
  await expect(host.getByText("I left it as it was.")).toBeVisible();
  await expectSetting(host, "just-me-sheet", "Off");
  expect(lastResult(requests[1])).toBe('Failed: the host refused "Let only you add photos". It was not changed. Tell them it is still as it was.');

  await askFor(host, "Actually, do it");
  await host.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(host.getByText("Only you can add photos now.")).toBeVisible();
  await expectSetting(host, "just-me-sheet", "On");
  await host.reload();
  await goToHostPage(host, "Settings");
  await expect(settingValue(host, "just-me-sheet")).toHaveText("On");
});

test("a new date from the assistant moves the date photos are kept until, on the plan card in front of the host", async ({ browser }) => {
  const host = await signedInHost(browser, "agent-date");
  const name = `Date party ${RUN}`;
  await answerWith(host, [(event) => says("", [save("Change the date", `${event}/details`, { name, date: "2028-05-20" })]), () => says("Moved to May.")]);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const kept = host.locator(".upgrade-card .kept");
  await expect(kept).toHaveText(/^Photos are kept until /);
  await expect(kept).not.toContainText("Jun 2028");

  await askFor(host, "Move it to 20 May 2028");
  await expect(host.getByText("Moved to May.")).toBeVisible();
  await expect(kept).toHaveText("Photos are kept until Mon 19 Jun 2028.");
  expect((await host.context().cookies()).map((cookie) => cookie.name)).not.toContain("host_saved");
});
