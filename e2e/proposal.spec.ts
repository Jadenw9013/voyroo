import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { createImportedTrip } from "./import-review";
import type { GuestView, OwnerView } from "../src/domain/proposal";

async function organizer(page: Page, baseURL: string) {
  const payload = Buffer.from(
    JSON.stringify({
      purpose: "account",
      expires: Date.now() + 600000,
      value: { id: "b".repeat(64), name: "River", email: "planner@example.com" },
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", "test-only-playwright-session-secret").update(payload).digest("base64url");
  await page.context().addCookies([{ name: "travel_account", value: payload + "." + signature, url: baseURL }]);
}
const phone = { width: 390, height: 844 };
const accessible = async (page: Page) => {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(
    result.violations
      .filter((v) => ["serious", "critical"].includes(v.impact || ""))
      .map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
};
async function inspect(page: Page, name: string) {
  if (!process.env.VOYROO_QA_SHOTS) return;
  const original = page.viewportSize()!;
  for (const [width, height] of [
    [360, 800],
    [390, 844],
    [768, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate((w) => {
      document.documentElement.dataset.theme = w === 390 ? "dark" : "light";
      document.documentElement.toggleAttribute("data-sunlight", w === 768);
    }, width);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(260);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({
      path: process.env.VOYROO_QA_SHOTS + "/" + name + "-" + width + ".jpg",
      quality: 85,
      animations: "disabled",
      mask: [page.locator('input[value*="http"],input[type="password"]')],
    });
  }
  await page.setViewportSize(original);
}

test("from a paste to a private reply, reviewed changes, reconfirmation and revocation", async ({ page, browser, baseURL }) => {
  test.setTimeout(180000);
  await page.setViewportSize(phone);
  await organizer(page, baseURL!);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async () => {
        throw new DOMException("Canceled", "AbortError");
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Blocked");
        },
      },
    });
  });
  const id = await createImportedTrip(page);
  const endpoint = "/api/t/" + id;
  const owner = async () => (await (await page.request.get(endpoint + "/proposal")).json()) as OwnerView;
  const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
  await page.reload();
  await inspect(page, "schedule");
  await button(page, "Share trip").click();
  await button(page, "Ask for responses").click();
  await expect(page.getByLabel("Proposal title")).toBeVisible();
  await page.getByLabel("Proposal title").fill("Spring circuit");
  await page.getByLabel("Still to confirm").fill("The academy needs to confirm our stay.");
  await inspect(page, "edit");
  await button(page, "Preview invitation").click();
  const preview = page.getByRole("dialog", { name: "Review invitation" });
  await expect(preview.getByText("Respond · Preview only")).toBeVisible();
  await expect(preview.locator(".invite-details")).not.toContainText(/\$|\bUSD\b/);
  await expect(preview.getByRole("button", { name: "Respond", exact: true })).toHaveCount(0);
  expect((await owner()).path).toBeNull();
  await button(page, "Back").click();
  await page.getByLabel("Show the estimated range").check();
  await button(page, "Preview invitation").click();
  await expect(preview.locator(".invite-details")).toContainText("USD each");
  await button(page, "Publish proposal").click();
  const group = page.getByRole("dialog", { name: "Group responses" });
  await expect(group.getByLabel("Proposal link")).toBeVisible();
  const link = await group.getByLabel("Proposal link").inputValue();
  expect(new URL(link).pathname.startsWith("/r/") && !!new URL(link).hash).toBe(true);
  await button(page, "Share invitation").click();
  await expect(group.locator("textarea")).toHaveCount(0);
  await button(page, "Copy message").click();
  const message = await group.getByLabel("Text for Copy message").inputValue();
  expect(message.includes(link) && !/passcode|\/join/i.test(message)).toBe(true);
  const guest = await browser.newContext({ viewport: phone, baseURL });
  try {
    const friend = await guest.newPage();
    const loaded = friend.waitForResponse((r) => r.url().endsWith("/api" + new URL(link).pathname));
    const doc = await friend.goto(link);
    expect(doc?.headers()["cache-control"]).toContain("no-store");
    expect(doc?.headers()["referrer-policy"]).toBe("no-referrer");
    expect((await doc!.text()).includes(link.split("#")[1])).toBe(false);
    const initial = (await (await loaded).json()) as GuestView;
    expect(initial.proposal.stops.length).toBeGreaterThan(20);
    expect(initial.mine).toBeNull();
    await expect(button(friend, "Respond")).toBeVisible();
    await inspect(friend, "invite");
    await accessible(friend);
    await button(friend, "Play highlights").click();
    const story = friend.getByRole("dialog", { name: "Trip highlights" });
    await expect(story).toBeVisible();
    await friend.keyboard.press("End");
    await expect(story.getByRole("button", { name: "Respond", exact: true })).toBeVisible();
    await inspect(friend, "decision");
    await story.getByRole("button", { name: "Respond", exact: true }).click();
    const reply = friend.getByRole("dialog", { name: "Your response" });
    await expect(reply).toBeVisible();
    await button(friend, "Maybe").click();
    await reply.getByLabel("Display name").fill("Alex");
    await reply.getByLabel(/Private question/).fill("PRIVATE-QUESTION-A");
    await reply.locator("summary").click();
    await reply.getByLabel("Dates and time off").fill("Waiting on approval");
    await reply.getByLabel(/Interested in/).selectOption("No");
    await inspect(friend, "response");
    await friend.setViewportSize({ width: 360, height: 460 });
    await reply.getByLabel(/Private question/).focus();
    await expect(reply.getByLabel(/Private question/)).toBeInViewport();
    if (process.env.VOYROO_QA_SHOTS) await friend.screenshot({ path: process.env.VOYROO_QA_SHOTS + "/keyboard.jpg" });
    await friend.setViewportSize(phone);
    await accessible(friend);
    await friend.route("**/api/r/*", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()), {
      times: 1,
    });
    await button(friend, "Send response").click();
    await expect(reply.getByRole("alert")).toContainText("No confirmation");
    await expect(reply.getByLabel(/Private question/)).toHaveValue("PRIVATE-QUESTION-A");
    await button(friend, "Try again").click();
    await expect(reply).toBeHidden();
    await expect(story.getByRole("button", { name: "Edit my response" })).toBeVisible();
    await friend.keyboard.press("Escape");
    await expect(friend.getByText("Sent to organizer", { exact: true })).toBeVisible();
    await expect(button(friend, "Play highlights")).toBeFocused();
    expect((await owner()).replies).toHaveLength(1);
    await button(page, "Refresh responses").click();
    await group.locator("summary").filter({ hasText: "Alex" }).click();
    await expect(group).toContainText("PRIVATE-QUESTION-A");
    await inspect(page, "responses");
    expect(JSON.stringify(await (await page.request.get(endpoint)).json())).not.toContain("PRIVATE-QUESTION-A");
    await button(friend, "Edit my response").click();
    await button(friend, "I’m in").click();
    await button(friend, "Update response").click();
    await expect(reply).toBeHidden();
    await button(page, "Refresh responses").click();
    await expect(group).toContainText("Confirm traveler");
    await button(page, "Confirm traveler").click();
    await expect(group).toContainText("1 confirmed traveler");
    const before = await owner();
    await button(friend, "Edit my response").click();
    const next = new Date(before.proposal!.endDate + "T12:00Z");
    next.setUTCDate(next.getUTCDate() + 1);
    const date = next.toISOString().slice(0, 10);
    const change = await page.request.post(endpoint + "/ops", { data: { ops: [{ op: "trip.update", set: { endDate: date } }] } });
    expect(change.ok()).toBe(true);
    expect((await owner()).proposal!.endDate).toBe(before.proposal!.endDate);
    await page.reload();
    await button(page, "Share trip").click();
    await button(page, "Ask for responses").click();
    await button(page, "Edit proposal").click();
    await button(page, "Preview invitation").click();
    await expect(preview).toContainText("Return moved 1 day later");
    await button(page, "Publish update").click();
    await expect(group).toContainText("1 need reconfirmation");
    await friend.bringToFront();
    await friend.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(reply).toContainText("Review the update");
    await button(friend, "Review my draft").click();
    await expect(reply.getByLabel(/Private question/)).toHaveValue("PRIVATE-QUESTION-A");
    await button(friend, "Update response").click();
    await expect(reply).toBeHidden();
    expect((await owner()).replies[0].needsReview).toBe(false);
    await group.getByText("Manage access", { exact: true }).click();
    await button(page, "Revoke proposal").click();
    await button(page, "Confirm · Revoke proposal").click();
    await expect(group).toContainText("Responses revoked");
    await friend.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(friend.getByText("This proposal link is no longer available.")).toBeVisible();
  } finally {
    await guest.close();
  }
});

test("a one-day invite works with a failed photo, enlarged text and independent activity choices", async ({
  page,
  browser,
  baseURL,
}) => {
  await organizer(page, baseURL!);
  const result = await page.request.post("/api/trips", {
    data: {
      name: "A day by the water",
      destination: "Islands",
      startDate: "2031-06-03",
      endDate: "2031-06-03",
      tz: "Europe/Lisbon",
      currency: "EUR",
      me: "River",
      passcode: "local-only",
    },
  });
  expect(result.ok()).toBeTruthy();
  const root = "/api/t/" + (await result.json()).id;
  const stops = [
    { id: "coast", title: "Coastal trail · 海岸步道と灯台をめぐる長い散歩道" },
    { id: "paddle", title: "Paddle lesson" },
  ];
  const ops = stops.flatMap((s, i) => [
    { op: "item.add", item: { ...s, kind: "activity", maybe: true, start: { date: "2031-06-03", time: i ? "14:00" : "09:00" } } },
    {
      op: "estimate.add",
      estimate: {
        id: "line" + i,
        itemId: s.id,
        title: s.title,
        basis: "person",
        optional: true,
        currency: "EUR",
        low: i ? 74 : 23,
      },
    },
  ]);
  expect((await page.request.post(root + "/ops", { data: { ops } })).ok()).toBe(true);
  const pub = await page.request.post(root + "/proposal", {
    data: {
      action: "publish",
      version: 0,
      tripVersion: 2,
      key: crypto.randomUUID(),
      settings: {
        title: "A day by the water",
        summary: "Meet by the pier",
        caveat: "",
        route: ["Islands"],
        cover: "wing",
        focus: 40,
        questions: ["note", "shoot"],
        ptoDays: 1,
        highlightIds: ["coast"],
        optionalIds: stops.map((s) => s.id),
        stops,
        showBudget: true,
      },
    },
  });
  expect(pub.ok()).toBe(true);
  const path = ((await pub.json()) as OwnerView).path!;
  const context = await browser.newContext({ baseURL, viewport: { width: 720, height: 450 }, reducedMotion: "reduce" });
  try {
    const guest = await context.newPage();
    guest.setDefaultTimeout(8000);
    await guest.route("**/flight-sunset-wing.jpg", (r) => r.abort());
    await guest.goto(path);
    await expect(guest.locator(".invite-fallback")).toContainText("Islands");
    await guest.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const respond = guest.getByRole("button", { name: "Respond", exact: true });
    await respond.focus();
    await guest.keyboard.press("Enter");
    const form = guest.getByRole("dialog", { name: "Your response" });
    await expect(form).toBeVisible();
    await guest.keyboard.press("Escape");
    await expect(guest.locator("dialog")).toHaveCount(0);
    await expect(respond).toBeFocused();
    await guest.keyboard.press("Enter");
    await form.getByRole("button", { name: "I’m in", exact: true }).click();
    await form.getByLabel("Display name").fill("Alex");
    await form.getByLabel(/Private question/).fill("PRINT-PRIVATE-FEEDBACK");
    await form.locator("summary").click();
    await form.getByLabel(/Interested in Coastal/).selectOption("No");
    await form.getByLabel(/Interested in Paddle/).selectOption("Yes");
    await expect(form.getByText(/Your estimate/)).toContainText("74");
    await expect(form.getByText(/Your estimate/)).not.toContainText("97");
    await guest.emulateMedia({ media: "print" });
    await expect(form).toBeHidden();
    await expect(guest.locator(".invite-details")).toBeVisible();
    await guest.emulateMedia({ media: "screen" });
    await form.getByRole("button", { name: "Send response" }).click();
    await expect(guest.getByText("Sent to organizer", { exact: true })).toBeVisible();
    await guest.reload();
    await guest.getByRole("button", { name: "Edit my response" }).click();
    await form.locator("summary").click();
    await expect(form.getByLabel(/Interested in Coastal/)).toHaveValue("No");
    await expect(form.getByLabel(/Interested in Paddle/)).toHaveValue("Yes");
    await form.getByRole("button", { name: "Withdraw response" }).click();
    await form.getByRole("button", { name: "Confirm withdrawal" }).click();
    await expect(guest.getByText("Response withdrawn", { exact: true })).toBeVisible();
    expect(JSON.stringify(await (await page.request.get(root + "/proposal")).json())).not.toContain("PRINT-PRIVATE-FEEDBACK");
  } finally {
    await context.close();
  }
});

test("invitation scenes use only the reviewed route and approved highlights", async ({ page, browser, baseURL }) => {
  await organizer(page, baseURL!);
  const result = await page.request.post("/api/trips", {
    data: {
      name: "Weekend on the coast",
      destination: "Krabi, Thailand",
      startDate: "2031-05-01",
      endDate: "2031-05-04",
      tz: "Asia/Bangkok",
      currency: "THB",
      me: "River",
      passcode: "sample-only",
    },
  });
  expect(result.ok()).toBe(true);
  const root = "/api/t/" + (await result.json()).id;
  const stops = [
    { id: "bay", title: "Railay Beach" },
    { id: "kayak", title: "Kayaking at Ao Thalane" },
  ];
  const ops = [...stops, { id: "hidden", title: "Maya Bay" }].map((s, i) => ({
    op: "item.add",
    item: { ...s, kind: "activity", notes: "PRIVATE-ADDRESS", start: { date: "2031-05-0" + (i + 1), time: "10:00" } },
  }));
  expect((await page.request.post(root + "/ops", { data: { ops } })).ok()).toBe(true);
  const pub = await page.request.post(root + "/proposal", {
    data: {
      action: "publish",
      version: 0,
      tripVersion: 2,
      key: crypto.randomUUID(),
      settings: {
        title: "A weekend in Krabi",
        summary: "Two mornings on the water.",
        caveat: "",
        route: ["Krabi, Thailand"],
        cover: "destination",
        focus: 50,
        questions: ["note"],
        ptoDays: 2,
        highlightIds: stops.map((s) => s.id),
        optionalIds: [],
        stops,
        showBudget: false,
      },
    },
  });
  expect(pub.ok()).toBe(true);
  const path = ((await pub.json()) as OwnerView).path!;
  const context = await browser.newContext({ baseURL, viewport: phone, reducedMotion: "reduce", colorScheme: "dark" });
  try {
    const friend = await context.newPage();
    const requested: string[] = [];
    friend.on("request", (request) => {
      if (request.resourceType() === "image") requested.push(new URL(request.url()).pathname);
    });
    await friend.goto(path);
    await expect(friend.locator(".invite-photo img")).toHaveJSProperty("src", new URL("/places/krabi.jpg", baseURL).href);
    await friend.getByRole("button", { name: "Play highlights" }).click();
    const dialog = friend.getByRole("dialog", { name: "Trip highlights" });
    const next = dialog.getByRole("button", { name: "Next slide" });
    await next.click();
    await expect(dialog.getByRole("img", { name: /Map of Krabi/ })).toBeVisible();
    await expect(dialog).not.toContainText("Maya Bay");
    await next.click();
    await expect(dialog.locator(".folio-photo")).toHaveAttribute("src", "/places/railay.jpg");
    await expect(dialog.locator(".folio-photo")).toHaveCSS("opacity", "1");
    if (process.env.VOYROO_STORY_SHOTS) await friend.screenshot({ path: process.env.VOYROO_STORY_SHOTS + "/invite-phone.jpg" });
    await dialog.getByRole("button", { name: "Show on map" }).click();
    await expect(dialog.getByRole("img", { name: /Railay Beach \(highlighted\)/ })).toBeVisible();
    await next.click();
    await expect(dialog.locator(".folio-photo")).toHaveAttribute("src", "/places/ao-thalane.jpg");
    await next.click();
    await expect(dialog.locator(".folio-calendar")).toBeVisible();
    await next.click();
    await expect(dialog.getByRole("button", { name: "Respond", exact: true })).toBeInViewport();
    await accessible(friend);
    expect(requested.some((path) => path.startsWith("/api/photo") || path.includes("maya-bay"))).toBe(false);
  } finally {
    await context.close();
  }
});
