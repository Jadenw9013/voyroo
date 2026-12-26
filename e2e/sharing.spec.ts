import AxeBuilder from "@axe-core/playwright";
import type { TripState } from "@/domain/types";
import { test, expect } from "./fixtures";

test("home logo and new trip work at phone, tablet and desktop widths", async ({ page }, testInfo) => {
  await page.goto("/t/guatemala/join");
  await page.getByLabel("Your first name").fill("Sam");
  await page.getByLabel("Passcode").fill("volcano");
  await page.getByRole("button", { name: "Join the trip" }).click();
  await page.waitForURL(/\/t\/guatemala$/);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: width <= 390 ? "dark" : "light" });
    await page.goto("/t/guatemala/plan");
    await expect(page.getByRole("link", { name: "Voyroo home", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share trip", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const stop = page.locator(".itinerary-list button[data-scheduled]").filter({ has: page.locator("time") }).first();
    const time = await stop.locator("time").boundingBox();
    const description = await stop.locator(".itinerary-stop-info").boundingBox();
    expect(time).not.toBeNull();
    expect(description).not.toBeNull();
    if (width <= 390) expect(time!.y).toBeLessThan(description!.y);
    if (width === 1440) expect(time!.x).toBeLessThan(description!.x);
    if (width === 390 || width === 1440) await page.screenshot({ path: testInfo.outputPath(`navigation-${width}.png`) });
    await page.getByRole("link", { name: "Voyroo home", exact: true }).click();
    await expect(page).toHaveURL(/\/\?all=1$/);
    if (width === 390 || width === 1440) await page.screenshot({ path: testInfo.outputPath(`workspace-${width}.png`) });
    if (width < 768) {
      // Phones start a new trip from the home page, one tap from any trip.
      await expect(page.getByRole("textbox", { name: "Tell the planner about your trip" })).toBeVisible();
      continue;
    }
    await page.goto("/t/guatemala/plan");
    await page.getByRole("link", { name: "New trip", exact: true }).click();
    await expect(page).toHaveURL(/\/\?new=1$/);
    await expect(page.getByRole("textbox", { name: "Tell the planner about your trip" })).toBeVisible();
  }
});

test("share a view-only itinerary without sign-up, then revoke it", async ({ page, browser }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { localStorage.setItem("test-copied", text); } } }));
  await page.goto("/t/guatemala/join");
  await page.getByLabel("Your first name").fill("Sam");
  await page.getByLabel("Passcode").fill("volcano");
  await page.getByRole("button", { name: "Join the trip" }).click();
  await page.waitForURL(/\/t\/guatemala$/);
  // The shared test server can retain a viewing link from a failed attempt.
  expect((await page.request.delete("/api/t/guatemala/preview")).ok()).toBe(true);
  // The seed has stays and activities. Supply a meal even when the dinner tests haven't run.
  const update = await page.request.post("/api/t/guatemala/ops", { data: { key: "sharing_setup", ops: [
    { op: "trip.update", set: { notes: "PRIVATE-NOTE-NOT-FOR-PRESENTATION" } },
    { op: "item.add", item: { id: "i_sharing_arch", kind: "activity", title: "Walk to Santa Catalina Arch", start: { date: "2026-11-24", time: "09:00" }, place: { name: "Santa Catalina Arch" } } },
    { op: "item.add", item: { id: "i_sharing_lunch", kind: "food", title: "Lunch at the market", start: { date: "2026-11-24", time: "12:00" }, place: { name: "Mercado Central" } } },
  ] } });
  expect(update.ok()).toBe(true);
  const { trip }: TripState = await (await page.request.get("/api/t/guatemala")).json();
  // The manage link carries the confirmation, so it never reaches the viewing link; nor does the price.
  const reservation = await page.request.post("/api/t/guatemala/ops", { data: { confirmed: true, ops: [{ op: "item.update", id: trip.items[0].id, set: { booking: { state: "booked", confirmation: "PRIVATE-CONFIRMATION-NOT-FOR-PRESENTATION", by: "Privbooker", price: { amount: 4321, currency: "USD" }, url: "https://example.com/manage/PRIVATE-CONFIRMATION-NOT-FOR-PRESENTATION" } } }] } });
  expect(reservation.ok()).toBe(true);
  // Item notes are where door codes and wifi passwords go; contacts are phone numbers.
  const itemPrivate = await page.request.post("/api/t/guatemala/ops", { data: { confirmed: true, ops: trip.items.slice(0, 3).map((item: { id: string }) => ({ op: "item.update", id: item.id, set: { notes: "Door code PRIVATE-ITEM-NOTE-NOT-FOR-PRESENTATION", contact: { phone: "+502 5555 0199" } } })) } });
  expect(itemPrivate.ok()).toBe(true);
  await page.getByRole("button", { name: "Share trip", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Share trip", exact: true });
  await sheet.getByRole("button", { name: "Copy invite", exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem("test-copied"))).toContain("/t/guatemala/join");
  await sheet.getByRole("button", { name: "Copy itinerary", exact: true }).click();
  const copied = await page.evaluate(() => localStorage.getItem("test-copied"));
  expect(copied).toContain("Times are local");
  expect(copied).not.toContain("PRIVATE-NOTE-NOT-FOR-PRESENTATION");
  await sheet.getByRole("button", { name: "Preview slideshow privately" }).click();
  const privatePreview = page.getByRole("dialog", { name: "Trip slideshow" });
  await expect(privatePreview.getByText("Private preview")).toBeVisible();
  await expect(privatePreview.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  await privatePreview.getByRole("button", { name: "Close slideshow" }).click();
  await expect(privatePreview).toHaveCount(0);
  expect(await (await page.request.get("/api/t/guatemala/preview")).json()).toEqual({ path: null });
  await sheet.getByRole("button", { name: "Create viewing link", exact: true }).click();
  const url = await sheet.getByLabel("Viewing link", { exact: true }).inputValue();
  await sheet.getByRole("button", { name: "Copy slideshow link" }).click();
  const slideshow = `${url}#slideshow`;
  expect(await page.evaluate(() => localStorage.getItem("test-copied"))).toBe(slideshow);
  await expect(sheet.getByRole("link", { name: "Preview slideshow" })).toHaveAttribute("href", new URL(slideshow).pathname + "#slideshow");
  await page.screenshot({ path: testInfo.outputPath("share-trip-mobile.png") });
  expect(url).toMatch(/\/p\/guatemala\/[a-f0-9]{64}$/);
  const guest = await browser.newContext({ baseURL: url, viewport: { width: 390, height: 844 } });
  try {
    const viewer = await guest.newPage();
    const response = await viewer.goto(url);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["cache-control"]).toContain("no-store");
    const html = await response!.text();
    expect(html).not.toContain("PRIVATE-NOTE-NOT-FOR-PRESENTATION");
    expect(html).not.toContain("PRIVATE-CONFIRMATION-NOT-FOR-PRESENTATION");
    expect(html).not.toContain("PRIVATE-ITEM-NOTE-NOT-FOR-PRESENTATION");
    expect(html).not.toContain("Privbooker");
    expect(html).not.toContain("example.com/manage");
    expect(html).not.toContain("4,321");
    expect(html).not.toContain("4321");
    // A stay's or a tour's phone is there to tap (the flight's isn't a business's).
    expect(html).toContain('href="tel:+50255550199"');
    await expect(viewer.getByText(/Shared travel guide/)).toBeVisible();
    const coverTitle = viewer.getByRole("heading", { level: 1 });
    await expect(coverTitle).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Print itinerary", exact: true })).toBeVisible();
    const coverPhoto = viewer.getByRole("region", { name: await coverTitle.innerText(), exact: true }).locator("img");
    expect((await coverPhoto.boundingBox())!.y).toBeLessThan((await coverTitle.boundingBox())!.y);
    await viewer.screenshot({ path: testInfo.outputPath("presentation-mobile.png") });
    await viewer.getByRole("link", { name: "View slideshow" }).click();
    const show = viewer.getByRole("dialog", { name: "Trip slideshow" });
    await expect(show).toBeVisible();
    await expect(show).toHaveCSS("height", "844px");
    await expect(show).toHaveCSS("width", "390px");
    await expect(viewer).toHaveURL(slideshow);
    await expect(show.getByRole("heading")).toHaveText(trip.name);
    await expect(show.getByRole("button", { name: "Previous slide" })).toBeDisabled();
    await show.getByRole("button", { name: "Next slide" }).click();
    await expect(show.getByRole("heading")).not.toHaveText(trip.name);
    await expect(show.getByRole("img", {name:/Map of/})).toBeVisible();
    await show.getByRole("button", { name: /Santa Catalina Arch/ }).first().click();
    await expect(show.locator("img.folio-photo")).toHaveAttribute("src", "/places/antigua.jpg");
    await expect.poll(() => show.locator("img.folio-photo").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await viewer.screenshot({ path: testInfo.outputPath("slideshow-mobile.png"), animations: "disabled" });
    await viewer.keyboard.press("ArrowLeft");
    await expect(show.getByRole("heading")).toHaveText("On the map");
    await viewer.keyboard.press("ArrowLeft");
    await expect(show.getByRole("heading")).toHaveText(trip.name);
    await viewer.keyboard.press("End");
    await show.getByRole("button", { name: "View itinerary" }).click();
    await expect(viewer.locator("#days-title")).toBeInViewport();
    await expect(show).toHaveCount(0);
    const highlights = viewer.getByRole("region", { name: "Trip highlights", exact: true });
    const cards = highlights.getByRole("link");
    await expect(cards).toHaveCount(3);
    const targets = await cards.evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(targets.map((href) => trip.items.find((item) => href === `#item-${item.id}`)?.kind).sort()).toEqual(["activity", "food", "stay"]);
    const rail = highlights.locator("ul");
    expect(await rail.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const featurePhoto = cards.filter({ hasText: "Santa Catalina Arch" }).locator("img");
    await expect(featurePhoto).toHaveAttribute("src", /&trip=guatemala&token=[a-f0-9]{64}$/);
    const authorizedPhoto = (await featurePhoto.getAttribute("src"))!;
    expect((await guest.request.get(authorizedPhoto)).status()).toBe(200);
    await highlights.evaluate((section) => section.scrollIntoView());
    await expect.poll(() => featurePhoto.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await viewer.screenshot({ path: testInfo.outputPath("highlights-mobile.png") });
    const target = await cards.first().getAttribute("href");
    expect(target).toMatch(/^#item-/);
    await cards.first().click();
    await expect(viewer.locator(target!)).toBeInViewport();
    await expect(viewer).toHaveURL(url + target);
    const longPlace = "Seattle–Tacoma International Airport, International Arrivals and Departures, South Terminal";
    const changed = await page.request.post("/api/t/guatemala/ops", { data: { confirmed: true, ops: [
      { op: "trip.update", set: { name: "Updated shared journey" } },
      { op: "item.update", id: trip.items[0].id, set: { title: "Updated public booking", place: { name: longPlace } } },
    ] } });
    expect(changed.ok()).toBe(true);
    // The existing preview updates through the real timer, without a page reload.
    await expect(viewer.getByRole("heading", { name: "Updated shared journey", exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(viewer.getByText("Updated public booking", { exact: true }).first()).toBeVisible();
    await expect(viewer.getByRole("textbox")).toHaveCount(0);
    await expect(viewer.getByText("PRIVATE-NOTE-NOT-FOR-PRESENTATION")).toHaveCount(0);
    await expect(viewer.getByText(/PRIVATE-ITEM-NOTE-NOT-FOR-PRESENTATION/)).toHaveCount(0);
    // Its pictures load through the viewing link, without a trip session.
    const photo = viewer.locator("img[src^='/api/photo?']").first();
    await expect(photo).toHaveAttribute("src", /&trip=guatemala&token=[a-f0-9]{64}$/);
    expect((await guest.request.get("/api/t/guatemala")).status()).toBe(401);
    expect((await guest.request.post("/api/t/guatemala/ops", { data: { ops: [] } })).status()).toBe(401);
    expect((await guest.cookies()).some((cookie) => cookie.name.startsWith("trip_") || cookie.name === "travel_account")).toBe(false);
    expect((await new AxeBuilder({ page: viewer }).analyze()).violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => v.id)).toEqual([]);
    const stop = viewer.locator(`#days details[id="item-${trip.items[0].id}"]`);
    const summary = stop.locator("summary");
    const time = summary.locator("time");
    const title = summary.getByText(/Updated public booking/);
    const place = summary.getByText(longPlace, { exact: true });
    for (const width of [320, 390, 1440]) {
      await viewer.setViewportSize({ width, height: 900 });
      await expect(summary).toHaveCSS("display", "grid");
      expect(await viewer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    expect((await time.boundingBox())!.x).toBeLessThan((await title.boundingBox())!.x);
    expect(await rail.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect((await cards.nth(1).boundingBox())!.x).toBeGreaterThan((await cards.first().boundingBox())!.x);
    await viewer.locator("#main").evaluate((section) => section.scrollIntoView());
    await viewer.screenshot({ path: testInfo.outputPath("presentation-desktop.png") });
    await viewer.locator("#days").evaluate((section) => section.scrollIntoView());
    await viewer.screenshot({ path: testInfo.outputPath("day-by-day-desktop.png") });

    await viewer.setViewportSize({ width: 320, height: 844 });
    await viewer.emulateMedia({ colorScheme: "dark" });
    await expect(time).toHaveCSS("font-size", "18px");
    await expect(title).toHaveCSS("font-size", "18px");
    await expect(place).toHaveCSS("font-size", "16px");
    expect(await place.evaluate((el) => el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) && el.scrollWidth <= el.clientWidth)).toBe(true);
    expect((await time.boundingBox())!.y).toBeLessThan((await title.boundingBox())!.y);
    expect((await time.boundingBox())!.x).toBe((await title.boundingBox())!.x);
    await viewer.locator("#days").evaluate((section) => section.scrollIntoView());
    await viewer.screenshot({ path: testInfo.outputPath("day-by-day-mobile-dark.png") });
    await summary.focus();
    await viewer.keyboard.press("Enter");
    await expect(stop).toHaveAttribute("open", "");
    await expect(stop.getByText("Where", { exact: true })).toBeVisible();
    const darkContrast = await new AxeBuilder({ page: viewer }).include("#days").withRules(["color-contrast"]).analyze();
    expect(darkContrast.violations.map((v) => v.id)).toEqual([]);

    await viewer.goto(slideshow);
    await viewer.reload();
    await expect(show.getByRole("heading")).toHaveText("Updated shared journey");
    await viewer.keyboard.press("Escape");
    await expect(show).toHaveCount(0);
    await viewer.getByRole("link", { name: "View slideshow" }).click();
    await expect(show).toBeVisible();
    await sheet.getByRole("button", { name: "Turn off viewing link", exact: true }).click();
    await expect(sheet.getByRole("button", { name: "Create viewing link", exact: true })).toBeEnabled();
    await expect(viewer.getByRole("heading", { name: "This viewing link is unavailable." })).toBeVisible({ timeout: 20_000 });
    expect((await guest.request.get(authorizedPhoto)).status()).toBe(204);
    await expect(show).toHaveCount(0);
  } finally { await guest.close(); }
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("blocked"); } } }));
  await sheet.getByRole("button", { name: "Copy invite", exact: true }).click();
  await expect(sheet.getByRole("textbox", { name: "Text to copy" })).toHaveValue(/\/t\/guatemala\/join/);
});
