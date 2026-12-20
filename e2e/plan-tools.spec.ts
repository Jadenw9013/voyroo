import { expect, test } from "./fixtures";

test.use({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });

test("find an offline booking, jump to a day and schedule a group idea", async ({ page, context }, testInfo) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true, value: { writeText: async (text: string) => localStorage.setItem("test-copied", text) },
  }));
  const created = await page.request.post("/api/trips", { data: {
    name: "Lakes and markets", destination: "Guatemala", startDate: "2027-03-01", endDate: "2027-03-12",
    tz: "America/Guatemala", currency: "GTQ", me: "Sam", passcode: "test-trip-passcode",
  } });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const base = `/t/${id}`;
  const added = await page.request.post(`/api${base}/ops`, { data: { ops: [
    { op: "item.add", item: { id: "ferry", title: "Morning ferry", kind: "transport", start: { date: "2027-03-08", time: "08:00" }, booking: { state: "booked", source: "Lago", confirmation: "BOAT-123" } } },
    { op: "item.add", item: { id: "cafe", title: "Café del Lago", kind: "food" } },
    { op: "reaction.set", itemId: "cafe", by: "Sam", vote: "in" },
  ] } });
  expect(added.ok()).toBe(true);
  await page.goto(`${base}/plan`);
  await page.getByRole("button", { name: "Jump to day" }).click();
  const march = page.getByRole("dialog", { name: "Jump to day" });
  await march.getByRole("button", { name: /Mar 8.*Morning ferry/ }).click();
  const day = page.locator("#day-2027-03-08-title");
  await expect(day).toBeFocused();
  await expect(day).toBeInViewport();
  const finder = page.getByRole("button", { name: "Find bookings", exact: true });
  await expect(finder).toBeInViewport();
  await context.setOffline(true);
  await finder.click();
  const search = page.getByRole("dialog", { name: "Find in trip" });
  const query = search.getByRole("searchbox");
  await query.fill("lago boat-123");
  await expect(search.getByText("Morning ferry", { exact: true })).toBeVisible();
  await search.getByRole("button", { name: "Copy code for Morning ferry" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("test-copied"))).toBe("BOAT-123");
  await search.getByRole("button", { name: "All stops" }).click();
  await query.fill("cafe");
  await expect(search.getByText("Café del Lago")).toBeVisible();
  await search.screenshot({ path: testInfo.outputPath("find-in-trip.png") });
  await search.getByRole("button", { name: "Close", exact: true }).click();
  await context.setOffline(false);
  await page.getByRole("navigation", { name: "Plan" }).getByRole("button", { name: "Ideas" }).click();
  await page.getByRole("button", { name: "Pick a day" }).click();
  const schedule = page.getByRole("dialog", { name: "Add to itinerary" });
  await schedule.getByRole("button", { name: /Mar 8.*Morning ferry/ }).click();
  await expect(schedule.getByRole("list", { name: "Already planned" })).toContainText("Morning ferry");
  await schedule.getByLabel("Time (optional)").fill("11:30");
  await schedule.getByRole("button", { name: "Add to Mon Mar 8" }).click();
  const toast = page.getByRole("status").filter({ hasText: "Added “Café del Lago” to Mon Mar 8" });
  await expect(toast.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.getByRole("navigation", { name: "Plan" }).getByRole("button", { name: "Days" }).click();
  await expect(page.locator("#day-2027-03-08")).toContainText("Café del Lago");
  await toast.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("navigation", { name: "Plan" }).getByRole("button", { name: "Ideas" }).click();
  await expect(page.getByRole("group", { name: "Votes on Café del Lago" }).getByRole("button", { name: "I'm in (1)" })).toHaveAttribute("aria-pressed", "true");
});
