import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { OwnerView } from "../src/domain/proposal";

const secret = "ONLY-IN-PRIVATE-ANSWER";
const itinerarySecret = "MEMBERS-ONLY-INFORMATION";
const publicTitle = "An island weekend";

async function account(context: BrowserContext, baseURL: string, letter: string) {
  // Only the local production build's isolated, synthetic session is accepted.
  expect(new URL(baseURL).hostname).toBe("localhost");
  const payload = Buffer.from(JSON.stringify({
    purpose: "account", expires: Date.now() + 180_000,
    value: { id: letter.repeat(64), name: "Nova", email: "nova@example.test" },
  })).toString("base64url");
  const signature = createHmac("sha256", "production-test-only-secret").update(payload).digest("base64url");
  await context.addCookies([{ name: "travel_account", value: `${payload}.${signature}`, url: baseURL }]);
}

async function publish(context: BrowserContext, baseURL: string) {
  await account(context, baseURL, "c");
  const created = await context.request.post("/api/trips", { data: {
    name: "Private travel board", destination: "Islands", startDate: "2031-06-03", endDate: "2031-06-05",
    tz: "Europe/Lisbon", currency: "EUR", me: "Nova", passcode: "test-only",
  } });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const root = `/api/t/${id}`;
  const edited = await context.request.post(root + "/ops", { data: { ops: [{ op: "item.add", item: {
    id: "walk", title: "Beach walk", kind: "activity", start: { date: "2031-06-04", time: "10:00" },
    booking: { state: "booked", confirmation: itinerarySecret, price: { amount: 81234, currency: "EUR" } },
    notes: itinerarySecret, place: { address: itinerarySecret },
  } }] } });
  expect(edited.ok()).toBe(true);
  const settings = {
    title: publicTitle, summary: "A quiet weekend by the water", caveat: "Ferry times are tentative",
    cover: "wing", focus: 50, showBudget: false, highlightIds: ["walk"], optionalIds: [],
    questions: ["note"], ptoDays: 2, route: ["Islands"], stops: [{ id: "walk", title: "Beach walk" }],
  };
  const read = async (): Promise<OwnerView> => (await context.request.get(root + "/proposal")).json();
  const act = async (data: object): Promise<OwnerView> => {
    const result = await context.request.post(root + "/proposal", { data: { ...data, key: randomUUID() } });
    expect(result.status()).toBe(200);
    expect(result.headers()["cache-control"]).toContain("no-store");
    return result.json();
  };
  const live = await act({ action: "publish", settings, tripVersion: 2, version: 0 });
  return { id, root, settings, path: live.path!, read, act };
}

async function controlled(page: Page) {
  await page.goto("/?new=1");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

async function assertNoPrivateStorage(page: Page, path: string) {
  const persisted = await page.evaluate(async () => {
    const urls = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
    }
    return { urls, data: JSON.stringify([localStorage, sessionStorage]) };
  });
  expect(persisted.urls.some(p => /^\/(api\/)?r\/|^\/api\/t\/[^/]+\/(proposal|thumb|receipts)/.test(p))).toBe(false);
  for (const text of [secret, itinerarySecret, publicTitle, path.split("#")[1]]) expect(persisted.data.includes(text)).toBe(false);
}

async function send(page: Page) {
  await page.getByRole("button", { name: "Respond", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Your response" });
  await sheet.getByRole("button", { name: "I’m in" }).click();
  await sheet.getByLabel("Display name").fill("Ellis");
  await sheet.getByLabel(/Private question/).fill(secret);
  await page.emulateMedia({ media: "print" });
  await expect(sheet).toBeHidden();
  await expect(page.locator(".invite-details h1")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await expect(sheet.getByLabel(/Private question/)).toHaveValue(secret);
  await sheet.getByRole("button", { name: "Send response" }).click();
  await expect(page.getByText("Sent to organizer")).toBeVisible();
}

test("worker keeps the invitation, private replies and restricted assets off disk, then rejects Back after revocation", async ({ context, browser, baseURL }) => {
  const trip = await publish(context, baseURL!);
  const guest = await browser.newContext({ baseURL, viewport: { width: 360, height: 720 } });
  try {
    const page = await guest.newPage();
    await controlled(page);
    const urls: string[] = [];
    page.on("request", request => urls.push(request.url()));
    const alias = trip.path.split("#")[0];
    expect(alias.includes(trip.id)).toBe(false);
    const api = page.waitForResponse(r => new URL(r.url()).pathname === "/api" + alias);
    const shell = await page.goto(trip.path);
    expect(shell?.headers()["cache-control"]).toContain("no-store");
    expect(shell?.headers()["referrer-policy"]).toBe("no-referrer");
    expect(shell?.headers()["x-robots-tag"]).toContain("noindex");
    const html = await shell!.text();
    expect([publicTitle, itinerarySecret, trip.id, trip.path.split("#")[1]].some(value => html.includes(value))).toBe(false);
    const payload = await api;
    expect(payload.headers()["cache-control"]).toContain("no-store");
    expect(await payload.text()).not.toMatch(/MEMBERS-ONLY|81234|Nova|Private travel board|booking|replies|room assignment/);
    await expect(page.getByRole("heading", { name: publicTitle })).toBeVisible();
    expect(urls.some(u => u.includes(trip.path.split("#")[1]) || /\/api\/t\//.test(u))).toBe(false);
    await send(page);
    const owner = await trip.read();
    expect(owner.replies[0].answer.note).toBe(secret);
    expect(owner.replies[0].confirmed).toBe(false);
    const statuses = await page.evaluate(async root => Promise.all(["", "/proposal", "/receipts/r-" + "a".repeat(48), "/thumb?item=walk&link=photo"].map(async suffix => (await fetch(root + suffix)).status)), trip.root);
    expect(statuses).toEqual([401, 401, 401, 401]);
    await assertNoPrivateStorage(page, trip.path);
    await guest.setOffline(true);
    await expect(page.getByText("Reconnect to open this invitation", { exact: true })).toBeVisible();
    const offline = await guest.newPage();
    const offlineResponse = await offline.goto(trip.path, { waitUntil: "domcontentloaded", timeout: 8_000 }).catch((reason: Error) => {
      // Offline navigation fails before an app document exists. Verify only
      // the reason code, since the full error may contain the capability.
      expect(/net::ERR_(?:FAILED|INTERNET_DISCONNECTED|NETWORK_CHANGED)|WebKit encountered an internal error/.test(reason.message)).toBe(true);
      return null;
    });
    expect(offlineResponse?.ok() ?? false).toBe(false);
    await expect(offline.locator("body")).not.toContainText(publicTitle);
    await expect(offline.locator("body")).not.toContainText(secret);
    await offline.close();
    await guest.setOffline(false);
    await expect(page.getByRole("heading", { name: publicTitle })).toBeVisible();
    await page.goto("/?new=1");
    await trip.act({ action: "revoke", version: owner.version });
    await page.goBack();
    await expect(page.getByText("This proposal link is no longer available.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit my response" })).toHaveCount(0);
    await assertNoPrivateStorage(page, trip.path);
  } finally { await guest.close(); }
});

test("stale replies require review, account changes clear a private sheet, and connected guests lose revoked access", async ({ context, browser, baseURL }) => {
  const trip = await publish(context, baseURL!);
  const guest = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const page = await guest.newPage();
    await controlled(page);
    await page.goto(trip.path);
    await send(page);
    await page.getByRole("button", { name: "Edit my response", exact: true }).click();
    await page.getByLabel(/Private question/).fill("My unsent edit");
    const newer = await trip.act({
      action: "publish", settings: { ...trip.settings, ptoDays: 3 }, version: (await trip.read()).version, tripVersion: 2,
    });
    expect(newer.replies[0].needsReview).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("Review the update before sending")).toBeVisible();
    await expect(page.getByLabel(/Private question/)).toHaveValue("My unsent edit");
    expect((await trip.read()).replies[0].answer.note).toBe(secret);
    await page.getByRole("button", { name: "Review my draft" }).click();
    await page.getByRole("button", { name: "Update response" }).click();
    await expect(page.getByText("Sent to organizer")).toBeVisible();
    expect((await trip.read()).replies[0].needsReview).toBe(false);
    await page.getByRole("button", { name: "Edit my response" }).click();
    await account(guest, baseURL!, "d");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByRole("dialog", { name: "Your response" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Respond", exact: true })).toBeVisible();
    await expect(page.getByText("Sent to organizer")).toHaveCount(0);
    expect(await page.content()).not.toContain("My unsent edit");
    const credential = (await guest.cookies()).find(c => c.name.startsWith("respond_"));
    expect(!!credential?.httpOnly && credential.secure).toBe(true);
    expect(await page.evaluate(async () => (await fetch("/api/account/logout", { method: "POST" })).ok)).toBe(true);
    // A subsequent visit may issue a new, anonymous credential.
    await expect.poll(async () => (await guest.cookies()).some(c => c.name === credential!.name && c.value === credential!.value)).toBe(false);
    await trip.act({ action: "revoke", version: (await trip.read()).version });
    await expect(page.getByText("This proposal link is no longer available.")).toBeVisible({ timeout: 22_000 });
    await assertNoPrivateStorage(page, trip.path);
  } finally { await guest.close(); }
});
