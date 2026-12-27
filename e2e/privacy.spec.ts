import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { standInFaceWorker } from "./face-stand-in";
import { BASE_URL, distinct, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");

async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = Date.now() + 60 * 60 * 1000;
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${expiresAt})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

async function createEvent(host: Page, name: string): Promise<string> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  return new URL(link).pathname;
}

test("one host cannot open another host's event page", async ({ browser, page }) => {
  const ana = await signedInHost(browser, `page-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `page-ben-${RUN}@example.com`);
  await createEvent(ana, `Page A ${RUN}`);
  const anaPage = new URL(ana.url()).pathname;
  expect(anaPage).toMatch(/^\/host\/events\/\d+$/);
  await expect(ana.getByRole("link", { name: "Open event" })).toBeVisible();

  const unknown = await ben.request.get("/host/events/99999999");
  const foreign = await ben.request.get(anaPage);
  expect(foreign.status()).toBe(404);
  expect(await foreign.text()).toBe(await unknown.text());
  expect((await page.goto(anaPage))?.status()).toBe(404);
});

test("each event is visible only through its own link", async ({ browser, page }) => {
  const wedding = `Ana's wedding ${RUN}`;
  const trip = `Ben's trip ${RUN}`;
  const ana = await signedInHost(browser, `ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `ben-${RUN}@example.com`);
  const weddingPath = await createEvent(ana, wedding);
  await createEvent(ben, trip);

  await page.goto(weddingPath);
  await joinAs(page, "Cleo");
  await expect(page.getByRole("heading", { name: wedding })).toBeVisible();
  await expect(page.getByText(trip)).toHaveCount(0);

  await ana.goto("/host");
  await expect(ana.getByText(trip)).toHaveCount(0);

  const guessed = await page.goto(`/e/${randomBytes(16).toString("hex")}`);
  expect(guessed?.status()).toBe(404);
  const malformed = await page.goto("/e/not-a-token");
  expect(malformed?.status()).toBe(404);
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("an event's zip holds only its own photos", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `zip-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `zip-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Zip A ${RUN}`);
  const benPath = await createEvent(ben, `Zip B ${RUN}`);

  for (const [path, who] of [[anaPath, "Alma"], [benPath, "Bruno"]] as const) {
    await page.context().clearCookies();
    await page.goto(path);
    await joinAs(page, who);
    await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
    await expect(page.locator("button.open")).toHaveCount(1);
  }

  const zip = async (path: string) => Buffer.from(await (await request.get(`${path}/photos.zip`)).body());
  const anaZip = await zip(anaPath);
  const benZip = await zip(benPath);
  expect(anaZip.includes("alma-")).toBe(true);
  expect(anaZip.includes("bruno-")).toBe(false);
  expect(benZip.includes("bruno-")).toBe(true);
  expect(benZip.includes("alma-")).toBe(false);

  await page.goto(anaPath);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download all" }).click();
  await page.locator("#download-sheet").getByRole("link", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toBe(`zip-a-${RUN}.zip`);
});

test("a host's events list shows only covers from their own events", async ({ browser, page }) => {
  const ana = await signedInHost(browser, `cover-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `cover-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Cover A ${RUN}`);
  await createEvent(ben, `Cover B ${RUN}`);

  await page.goto(anaPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);

  await ana.goto("/host");
  const anaRow = ana.locator("a.row", { hasText: `Cover A ${RUN}` });
  await expect(anaRow.locator("img.cover")).toHaveAttribute("src", new RegExp(`^${anaPath}/photos/[0-9a-f-]{36}/display$`));
  await expect(anaRow).toContainText("1 photo");

  await ben.goto("/host");
  const benRow = ben.locator("a.row", { hasText: `Cover B ${RUN}` });
  await expect(benRow.locator(".cover")).toHaveText("C");
  await expect(benRow).toContainText("0 photos");
  await expect(ben.locator("img.cover")).toHaveCount(0);
  expect(await ben.content()).not.toContain(anaPath);
});

test("another event's link never shows a photo's screen-sized copy", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `disp-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `disp-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Display A ${RUN}`);
  const benPath = await createEvent(ben, `Display B ${RUN}`);

  await page.goto(anaPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const thumb = (await page.locator("button.open img").first().getAttribute("src"))!;
  const display = thumb.replace(/thumb$/, "display");
  const photoId = display.split("/")[4]!;

  expect((await request.get(display)).status()).toBe(200);
  expect((await request.get(`${benPath}/photos/${photoId}/display`)).status()).toBe(404);
});

test("event pages, photos and host pages tell search engines not to index them", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `robots-ana-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Robots A ${RUN}`);
  const hostPage = new URL(ana.url()).pathname;

  await page.goto(anaPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const thumb = (await page.locator("button.open img").first().getAttribute("src"))!;
  const original = thumb.replace(/thumb$/, "original");

  for (const url of [anaPath, thumb, original]) {
    expect((await page.request.get(url)).headers()["x-robots-tag"], url).toContain("noindex");
  }
  for (const url of ["/host", hostPage]) {
    expect((await ana.request.get(url)).headers()["x-robots-tag"], url).toContain("noindex");
  }
  expect((await request.get("/")).headers()["x-robots-tag"]).toBeUndefined();
});

test("another event's photo id in the hash shows nothing", async ({ browser, page }) => {
  const ana = await signedInHost(browser, `hash-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `hash-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Hash A ${RUN}`);
  const benPath = await createEvent(ben, `Hash B ${RUN}`);
  await page.goto(anaPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const anaPhoto = (await page.locator("button.open").first().getAttribute("data-id"))!;

  await page.context().clearCookies();
  await page.goto(`${benPath}#photo-${anaPhoto}`);
  await expect(page.getByRole("heading", { name: `Hash B ${RUN}` })).toBeVisible();
  await expect(page.locator("button.open")).toHaveCount(0);
  await expect(page.locator("#viewer")).not.toBeVisible();
  await expect(page.locator("#full")).not.toHaveAttribute("src", /.+/);
});

test("an event's manifest never names another event", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `man-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `man-ben-${RUN}@example.com`);
  const anaName = `Manifest A ${RUN}`;
  const benName = `Manifest B ${RUN}`;
  const anaPath = await createEvent(ana, anaName);
  const benPath = await createEvent(ben, benName);

  const anaManifest = await (await request.get(`${anaPath}/manifest.webmanifest`)).json();
  expect(anaManifest.name).toBe(anaName);
  expect(anaManifest.start_url).toBe(anaPath);
  expect(JSON.stringify(anaManifest)).not.toContain(benName);
  expect(JSON.stringify(anaManifest)).not.toContain(benPath);

  await page.goto(anaPath);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", `${anaPath}/manifest.webmanifest`);
  expect(await page.content()).not.toContain(benPath);

  const guessed = await request.get(`/e/${randomBytes(16).toString("hex")}/manifest.webmanifest`);
  expect(guessed.status()).toBe(404);
});

test("a password protected event's photo and thumbnail URLs need the cookie", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `pwp-ana-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Locked ${RUN}`);
  await page.goto(anaPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const thumb = (await page.locator("button.open img").first().getAttribute("src"))!;
  const original = thumb.replace(/thumb$/, "original");
  const display = thumb.replace(/thumb$/, "display");
  expect((await request.get(thumb)).status()).toBe(200);
  expect((await request.get(display)).status()).toBe(200);

  // A password comes with a paid plan; new events start free.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${anaPath.split("/").pop()}'`);
  await ana.reload();
  await goToHostPage(ana, "Settings");
  await ana.getByRole("button", { name: /^Who can join/ }).click();
  await ana.getByRole("switch", { name: "Password protect this event" }).check();
  await ana.getByLabel("Password", { exact: true }).fill("hunter22");
  await ana.getByRole("button", { name: "Save password" }).click();
  await expect(ana.locator("#toast")).toHaveText("Saved");
  await ana.keyboard.press("Escape");
  await goToHostPage(ana, "Share");
  await expect(ana.getByText("Guests will also need the password")).toBeVisible();

  for (const url of [thumb, display, original, `${original}?download`, `${anaPath}/photos.zip`]) {
    expect((await request.get(url)).status()).toBe(401);
  }
  expect((await ana.request.get(thumb)).status()).toBe(200);
});

test("a photo the AI check flagged stays hidden from other guests until the host approves it", async ({ browser, page }) => {
  const ana = await signedInHost(browser, `flag-ana-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Flagged ${RUN}`);
  await page.goto(anaPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const thumb = (await page.locator("button.open img").first().getAttribute("src"))!;
  const photoId = thumb.split("/").at(-2)!;
  const urls = ["thumb", "display", "original"].map((kind) => thumb.replace(/thumb$/, kind));
  runSql(`UPDATE photos SET approved = 0, flag = 'nudity' WHERE id = '${photoId}'`);

  const ben = await (await browser.newContext()).newPage();
  await ben.goto(anaPath);
  await joinAs(ben, "Ben");
  await expect(ben.locator("#grid figure")).toHaveCount(0);
  for (const url of urls) expect((await ben.request.get(url)).status(), url).toBe(404);

  await page.reload();
  await expect(page.getByRole("img", { name: "Waiting for the host" })).toBeVisible();
  await expect(page.getByText("May show nudity")).toHaveCount(0);

  await ana.reload();
  await expect(ana.getByText("May show nudity")).toBeVisible();
  await expect(ana.getByRole("button", { name: "Approve all" })).toHaveCount(0);
  await ana.locator(".pending-photo").getByRole("button", { name: "Approve photo by Alma", exact: true }).click();
  await expect(ana.getByRole("heading", { name: /To review/ })).toHaveCount(0);

  await ben.reload();
  await expect(ben.locator("#grid figure")).toHaveCount(1);
  for (const url of urls) expect((await ben.request.get(url)).status(), url).toBe(200);
});

function downloadToken(eventId: string): string {
  const out = runSql(`SELECT download_token FROM events WHERE id = ${Number(eventId)}`);
  return JSON.parse(out.toString())[0].results[0].download_token;
}

test("the emailed zip link downloads only its own event's photos", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `dl-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `dl-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Link A ${RUN}`);
  const anaEventId = new URL(ana.url()).pathname.split("/").pop()!;
  const benPath = await createEvent(ben, `Link B ${RUN}`);
  for (const [path, who] of [[anaPath, "Alma"], [benPath, "Bruno"]] as const) {
    await page.context().clearCookies();
    await page.goto(path);
    await joinAs(page, who);
    await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
    await expect(page.locator("button.open")).toHaveCount(1);
  }

  // The local Worker can't reach the email service, so the link is read from the database.
  await ana.goto(anaPath);
  await ana.locator("#download-all").click();
  await ana.getByRole("button", { name: "Email me a zip link" }).click();
  await expect(ana.locator("#email-zip-status")).not.toBeEmpty();
  const link = `/download/${downloadToken(anaEventId)}.zip`;
  const zip = Buffer.from(await (await request.get(link)).body());
  expect(zip.includes("alma-")).toBe(true);
  expect(zip.includes("bruno-")).toBe(false);

  const foreign = await ben.request.post(`/host/events/${anaEventId}/download-link`, { maxRedirects: 0 });
  expect(foreign.status()).toBe(404);
  expect((await request.get(`/download/${randomBytes(16).toString("hex")}.zip`)).status()).toBe(404);
});

test("a slideshow shows only its own event's photos", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `ss-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `ss-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Slide A ${RUN}`);
  const benPath = await createEvent(ben, `Slide B ${RUN}`);
  // The slideshow comes with a paid plan.
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${anaPath.split("/").pop()}'`);
  await page.goto(benPath);
  await joinAs(page, "Bruno");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  const benPhoto = (await page.locator("button.open img").first().getAttribute("src"))!.split("/")[4]!;

  const anaList = (await (await request.get(`${anaPath}/slideshow/photos`)).json()) as { ids: string[] };
  expect(anaList.ids).toEqual([]);
  const benList = (await (await request.get(`${benPath}/slideshow/photos`)).json()) as { ids: string[] };
  expect(benList.ids).toEqual([benPhoto]);

  const anaLogo = randomBytes(16).toString("hex");
  const benLogo = randomBytes(16).toString("hex");
  runSql(`UPDATE events SET logo = '${anaLogo}' WHERE share_token = '${anaPath.split("/").pop()}'`);
  runSql(`UPDATE events SET logo = '${benLogo}' WHERE share_token = '${benPath.split("/").pop()}'`);

  await ana.goto(`${anaPath}/slideshow`);
  await expect(ana.getByText("Waiting for photos")).toBeVisible();
  await expect(ana.locator("#stage img.on")).toHaveCount(0);
  await expect(ana.locator("#empty .logo")).toHaveCount(0);
  expect(await ana.content()).not.toContain(anaLogo);
  expect(await ana.content()).not.toContain(benPhoto);
  expect(await ana.content()).not.toContain(benLogo);
  for (const logo of [anaLogo, benLogo]) expect((await request.get(`${anaPath}/logo/${logo}`)).status()).toBe(404);
  expect((await request.get(`/e/${randomBytes(16).toString("hex")}/slideshow/photos`)).status()).toBe(404);
});

test("before the reveal, a guest's Photos I'm in tab never shows or fetches someone else's photo", async ({ browser, page, context }) => {
  const token = randomBytes(16).toString("hex");
  const path = `/e/${token}`;
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled, reveal_mode) VALUES ('faces-reveal-${RUN}@example.com', 'Reveal faces ${RUN}', date('now'), '${token}', ${Date.now()}, 1, 'never')`);

  const other = await (await browser.newContext()).newPage();
  await other.goto(path);
  await joinAs(other, "Olga");
  await other.locator("#pick").setInputFiles({ name: "o.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(other.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1);
  const otherId = (await other.locator("#grid button.open").getAttribute("data-id"))!;

  await page.goto(path);
  await joinAs(page, "Pia");
  await page.locator("#pick").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1);
  const ownId = (await page.locator("#grid button.open").getAttribute("data-id"))!;
  await standInFaceWorker(context, [otherId, ownId]);
  const asked: string[] = [];
  context.on("request", (request) => asked.push(request.url()));
  await page.reload();

  await page.getByRole("button", { name: "Photos I’m in" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#selfie-sheet").getByRole("button", { name: "Take a selfie" }).click();
  await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#found-progress")).toHaveText("Checked 1 of 1");
  await expect(page.locator("#found-grid button.open")).toHaveCount(1);
  await expect(page.locator("#found-grid button.open")).toHaveAttribute("data-id", ownId);
  expect(asked.some((url) => url.includes(`/photos/${ownId}/thumb`))).toBe(true);
  expect(asked.filter((url) => url.includes(otherId))).toEqual([]);
  expect(await page.content()).not.toContain(otherId);
});

function companyOrigin(name: string): string {
  const url = new URL(BASE_URL);
  url.hostname = `${name}-${RUN}.localhost`;
  return url.origin;
}

function idOf(sql: string): number {
  return JSON.parse(runSql(sql))[0].results[0].id as number;
}

function addCompanyEvent(name: string, origin: string, member: string, eventName: string): { token: string; eventId: number } {
  runSql(`INSERT INTO sites (name, created_at) VALUES ('${name}', 0)`);
  const siteId = idOf(`SELECT id FROM sites WHERE name = '${name}'`);
  const token = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('${new URL(origin).hostname}', ${siteId}, 1);
     INSERT INTO site_members (site_id, email, created_at) VALUES (${siteId}, '${member}', 0);
     INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, site_id) VALUES ('${member}', '${eventName}', date('now'), '${token}', ${Date.now()}, 'guests_50', ${siteId})`,
  );
  return { token, eventId: idOf(`SELECT id FROM events WHERE share_token = '${token}'`) };
}

test("a company's address and members never reach another company's event or a personal one", async ({ browser, page, request }) => {
  const acme = companyOrigin("acme");
  const globex = companyOrigin("globex");
  const acmeLaunch = `Acme launch ${RUN}`;
  const globexParty = `Globex party ${RUN}`;
  const birthday = `Cleo birthday ${RUN}`;
  const acmeEvent = addCompanyEvent(`Acme ${RUN}`, acme, `co-ann-${RUN}@example.com`, acmeLaunch);
  const globexEvent = addCompanyEvent(`Globex ${RUN}`, globex, `co-ben-${RUN}@example.com`, globexParty);
  const personalToken = randomBytes(16).toString("hex");
  runSql(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('co-cleo-${RUN}@example.com', '${birthday}', date('now'), '${personalToken}', ${Date.now()})`,
  );

  await page.goto(`${acme}/e/${acmeEvent.token}`);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("button.open")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: acmeLaunch })).toBeVisible();
  const thumb = (await page.locator("button.open img").first().getAttribute("src"))!;
  const display = thumb.replace(/thumb$/, "display");
  expect((await page.goto(`${acme}${display}`))?.status()).toBe(200);

  const unknown = await (await page.goto(`${acme}/e/${randomBytes(16).toString("hex")}`))!.text();
  for (const token of [globexEvent.token, personalToken]) {
    const other = await page.goto(`${acme}/e/${token}`);
    expect(other?.status()).toBe(404);
    expect(await other!.text()).toBe(unknown);
  }
  expect(unknown).not.toContain(globexParty);
  expect(unknown).not.toContain(birthday);

  const onGlobex = await page.goto(`${globex}/e/${acmeEvent.token}`);
  expect(onGlobex?.status()).toBe(404);
  expect(await onGlobex!.text()).not.toContain(acmeLaunch);
  for (const photo of [thumb, display]) {
    expect((await page.goto(`${globex}${photo}`))?.status()).toBe(404);
    expect((await request.get(photo)).status()).toBe(404);
  }

  const onMain = await request.get(`/e/${acmeEvent.token}`, { headers: { accept: "text/html" }, maxRedirects: 0 });
  expect(onMain.status()).toBe(302);
  expect(onMain.headers().location).toBe(`https://${new URL(acme).hostname}/e/${acmeEvent.token}`);

  const ben = await signedInHost(browser, `co-ben-${RUN}@example.com`);
  expect((await ben.request.get(`/host/events/${acmeEvent.eventId}`)).status()).toBe(404);
  expect((await ben.request.get(`/host/events/${globexEvent.eventId}`)).status()).toBe(200);
});

test("another event's link never opens any of a photo's files or lists it", async ({ browser, page, request }) => {
  const ana = await signedInHost(browser, `files-ana-${RUN}@example.com`);
  const ben = await signedInHost(browser, `files-ben-${RUN}@example.com`);
  const anaPath = await createEvent(ana, `Files A ${RUN}`);
  const benPath = await createEvent(ben, `Files B ${RUN}`);
  await page.goto(anaPath);
  await joinAs(page, "Alma");
  await page.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(1);
  const id = (await page.locator("#grid button.open").getAttribute("data-id"))!;

  for (const file of ["thumb", "display", "original"]) {
    expect((await request.get(`${anaPath}/photos/${id}/${file}`)).status(), file).toBe(200);
    expect((await request.get(`${benPath}/photos/${id}/${file}`)).status(), file).toBe(404);
    expect((await request.get(`/e/${randomBytes(16).toString("hex")}/photos/${id}/${file}`)).status(), file).toBe(404);
  }
  expect(await (await request.get(anaPath)).text()).toContain(id);
  expect(await (await request.get(benPath)).text()).not.toContain(id);
});
