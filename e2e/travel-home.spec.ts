import { expect, test } from "./fixtures";
import { addDays, todayIn } from "../src/domain/time";

test("Today shows the current stop, next stop, travel tools and the group's ideas", async ({ page }, info) => {
  const tz = "America/Guatemala";
  const today = todayIn(tz, Date.now());
  await page.clock.setFixedTime(new Date(today + "T09:20:00-06:00"));
  const created = await page.request.post("/api/trips", { data: {
    name: "Lake Atitlán", destination: "Guatemala", startDate: addDays(today, -3), endDate: addDays(today, 5),
    tz, homeTz: "America/Los_Angeles", currency: "GTQ", me: "Sam", passcode: "test-trip-passcode",
  } });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const added = await page.request.post(`/api/t/${id}/ops`, { data: { ops: [
    { op: "trip.update", set: { cover: "/guatemala-hero-sunset.jpg" } },
    { op: "item.add", item: { id: "kayak", title: "Morning kayak tour", kind: "activity", place: { name: "Santa Cruz pier" },
      start: { date: today, time: "09:00" }, end: { date: today, time: "10:30" }, booking: { state: "booked", confirmation: "PADDLE-22" } } },
    { op: "item.add", item: { id: "cafe", title: "Lunch at Café Sabor", kind: "food", start: { date: today, time: "12:30" } } },
    { op: "item.add", item: { id: "inn", title: "Casa del Lago", kind: "stay", start: { date: addDays(today, -1) }, end: { date: addDays(today, 2) } } },
    { op: "item.add", item: { id: "market", title: "Artisan market", kind: "activity" } },
    { op: "item.add", item: { id: "walk", title: "Lakeside walk", kind: "activity" } },
    { op: "reaction.set", itemId: "walk", by: "Sam", vote: "in" },
  ] } });
  expect(added.ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/t/${id}`);
  await expect(page.getByText("Day 4 of 9")).toBeVisible();
  await expect(page.getByRole("group", { name: "Trip clocks" })).toContainText("9:20 AM");
  await expect(page.getByRole("region", { name: "Now", exact: true })).toContainText("Morning kayak tour");
  await expect(page.getByRole("button", { name: /Next · .*Lunch at Café Sabor/ })).toBeVisible();
  const tools = page.getByRole("navigation", { name: "Travel shortcuts" });
  const idea = page.getByRole("region", { name: "Free time" });
  await expect(idea).toContainText("Lakeside walk");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 940 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("button", { name: "Ask Voyroo", exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`today-${width}.png`) });
  }
  await page.keyboard.press("/");
  const chat = page.getByRole("dialog", { name: "Ask Voyroo" });
  await expect(chat).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chat).toBeHidden();
  await tools.getByRole("button", { name: "Bookings" }).click();
  const finder = page.getByRole("dialog", { name: "Find in trip" });
  await expect(finder).toContainText("PADDLE-22");
  await finder.getByRole("searchbox").fill("a/b");
  await expect(chat).toBeHidden();
  await finder.getByRole("button", { name: "Close", exact: true }).click();
  await idea.getByRole("button", { name: "Shuffle ideas" }).click();
  await expect(idea).toContainText("Artisan market");
  await idea.getByRole("button", { name: /Artisan market/ }).click();
  await expect(page).toHaveURL(/\/item\/market$/);
  await page.goto("/?all=1");
  await expect(page.getByRole("textbox", { name: "Tell the planner about your trip" })).toBeEnabled();
  await expect(page.getByRole("link", { name: /Lake Atitlán/ })).toContainText("Open Today");
  await page.screenshot({ path: info.outputPath("my-trips.png") });
  await page.getByRole("link", { name: /Lake Atitlán/ }).click();
  await expect(page).toHaveURL(new RegExp(`/t/${id}$`));
});
