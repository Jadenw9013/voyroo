import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function captureClipboard(page: Page) {
  await page.addInitScript(() => {
    const clipboard = (text: string) => {
      if (document.documentElement.dataset.blockCopy) throw new Error("Clipboard permission denied");
      document.documentElement.dataset.testCopied = text;
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (text: string) => clipboard(text),
      write: async ([item]: ClipboardItem[]) => clipboard(await (await item.getType("text/plain")).text()),
    } });
  });
}

test("the trip owner can reset and copy the current passcode from Trip and Share trip", async ({ page, context, browser, baseURL }, info) => {
  await page.setViewportSize({ width: 390, height: 660 });
  await captureClipboard(page);
  // Issue a synthetic account to the isolated Playwright server, which runs without OAuth.
  const payload = Buffer.from(JSON.stringify({
    purpose: "account",
    expires: Date.now() + 120_000,
    value: { id: "c".repeat(64), name: "Ana", email: "ana@example.com" },
  })).toString("base64url");
  const signature = createHmac("sha256", "test-only-playwright-session-secret").update(payload).digest("base64url");
  await context.addCookies([{ name: "travel_account", value: `${payload}.${signature}`, url: baseURL! }]);
  const oldPasscode = "test-old-code";
  const newPasscode = "test-new-code";
  const created = await page.request.post("/api/trips", { data: {
    name: "Passcode settings", destination: "Lima", startDate: "2027-05-01", endDate: "2027-05-04",
    tz: "America/Lima", currency: "PEN", me: "Ana", passcode: oldPasscode,
  } });
  expect(created.status()).toBe(200);
  const { id } = await created.json();
  const tripPath = `/t/${id}`;
  const member = await browser.newContext({ baseURL });
  const newcomer = await browser.newContext({ baseURL });
  const join = (guest: typeof member, passcode: string) => guest.request.post(`/api${tripPath}/join`, { data: { name: "Bo", passcode } });
  try {
    expect((await join(member, oldPasscode)).status()).toBe(200);
    await page.goto(`${tripPath}/trip`);
    const panel = page.getByRole("region", { name: "Trip passcode" });
    const copy = panel.getByRole("button", { name: "Copy passcode", exact: true });
    await expect(copy).toBeInViewport();
    await copy.click();
    await expect(page.locator("html")).toHaveAttribute("data-test-copied", oldPasscode);
    const change = panel.getByRole("button", { name: "Change passcode", exact: true });
    await expect(change).toBeInViewport();
    await change.click();
    const sheet = page.getByRole("dialog", { name: "Change trip passcode" });
    await expect(sheet.getByLabel("Current passcode")).toHaveCount(0);
    await sheet.getByRole("button", { name: "Copy passcode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-test-copied", oldPasscode);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    await page.getByRole("button", { name: "Share trip", exact: true }).click();
    const share = page.getByRole("dialog", { name: "Share trip", exact: true });
    const copyFromShare = share.getByRole("button", { name: "Copy passcode" });
    await expect(copyFromShare).toBeInViewport({ ratio: 1 });
    const copyItinerary = share.getByRole("button", { name: "Copy itinerary", exact: true });
    await expect(copyItinerary).not.toBeInViewport();
    await copyItinerary.scrollIntoViewIfNeeded();
    await expect(copyItinerary).toBeInViewport({ ratio: 1 });
    await expect(copyFromShare).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("share-trip-passcode.png") });
    await copyFromShare.click();
    await expect(share.getByText("Passcode copied.")).toBeVisible();
    await share.getByRole("button", { name: "Change passcode" }).click();
    const passcode = sheet.getByLabel("New passcode", { exact: true });
    await passcode.fill(newPasscode);
    await sheet.getByRole("button", { name: "Show passcode" }).click();
    await expect(passcode).toHaveAttribute("type", "text");
    await sheet.getByRole("button", { name: "Hide passcode" }).click();
    await sheet.getByRole("button", { name: "Save new passcode" }).click();
    await expect(sheet.getByRole("status")).toHaveText("Passcode changed.");
    await expect(sheet.getByText(newPasscode)).toHaveCount(0);
    await sheet.getByRole("button", { name: "Copy passcode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-test-copied", newPasscode);
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(share).toBeVisible();

    // Reopen the share sheet and request the latest saved code with clipboard access blocked.
    await share.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Share trip", exact: true }).click();
    await page.evaluate(() => { document.documentElement.dataset.blockCopy = "true"; });
    await share.getByRole("button", { name: "Copy passcode" }).click();
    await expect(share.getByLabel("Passcode to copy")).toHaveValue(newPasscode);

    expect((await join(newcomer, oldPasscode)).status()).toBe(403);
    expect((await join(newcomer, newPasscode)).status()).toBe(200);
    expect((await member.request.get(`/api${tripPath}`)).status()).toBe(200);
    const memberPage = await member.newPage();
    await memberPage.goto(`${tripPath}/trip`);
    await memberPage.locator('html[data-hydrated="true"]').waitFor({ state: "attached" });
    await expect(memberPage.getByRole("heading", { name: "Passcode settings" })).toBeVisible();
    await expect(memberPage.getByRole("button", { name: "Change passcode", exact: true })).toHaveCount(0);
    await expect(memberPage.getByRole("region", { name: "Trip passcode" })).toContainText("Google account that created this trip");
    await memberPage.getByRole("button", { name: "Share trip", exact: true }).click();
    await expect(memberPage.getByRole("button", { name: "Copy passcode", exact: true })).toHaveCount(0);
  } finally {
    await Promise.all([member.close(), newcomer.close()]);
  }
});

test("a trip without a recorded owner keeps passcode availability visible while sharing", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await captureClipboard(page);
  const created = await page.request.post("/api/trips", { data: {
    name: "Shared trip", destination: "Lima", startDate: "2027-05-01", endDate: "2027-05-04",
    tz: "America/Lima", currency: "PEN", me: "Ana", passcode: "test-shared-code",
  } });
  expect(created.status()).toBe(200);
  const { id } = await created.json();
  await page.goto(`/t/${id}/trip`);
  const passcode = page.getByRole("region", { name: "Trip passcode" });
  await expect(passcode).toContainText("Current code unavailable to copy.");
  await expect(passcode.getByRole("button", { name: "Copy passcode" })).toHaveCount(0);
  await page.getByRole("button", { name: "Share trip", exact: true }).click();
  const share = page.getByRole("dialog", { name: "Share trip", exact: true });
  await share.getByRole("button", { name: "Copy itinerary", exact: true }).scrollIntoViewIfNeeded();
  await expect(share.getByText("Current code unavailable to copy.")).toBeInViewport({ ratio: 1 });
  const change = share.getByRole("button", { name: "Change passcode", exact: true });
  await expect(change).toBeInViewport({ ratio: 1 });
  await change.click();
  const sheet = page.getByRole("dialog", { name: "Change trip passcode" });
  await sheet.getByLabel("Current passcode").fill("test-shared-code");
  await sheet.getByLabel("New passcode").fill("test-replacement-code");
  await sheet.getByRole("button", { name: "Save new passcode" }).click();
  await sheet.getByRole("button", { name: "Copy passcode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-test-copied", "test-replacement-code");
});
