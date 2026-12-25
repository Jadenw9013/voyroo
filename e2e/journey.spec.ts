import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures";
import { createImportedTrip } from "./import-review";
import type { Trip } from "../src/domain/types";

test("the pasted journey keeps both clocks, overnight coverage, task dependencies and safe downloads", async ({ page, context }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
  await page.clock.setFixedTime(new Date("2027-03-01T12:00:00Z"));
  const id = await createImportedTrip(page);
  const path = "/t/" + id;
  const current = async (): Promise<Trip> => (await (await page.request.get("/api" + path)).json()).trip;
  const original = await current();
  const first = page.locator("#day-" + original.startDate);
  const last = page.locator("#day-" + original.endDate);
  await expect(first).toContainText("In transit");
  await expect(last).toContainText("1h 35m connection");
  await expect(last).toContainText("9:40 AM");
  const train = original.items.find((i) => i.journey?.mode === "train")!;
  const day = page.locator("#day-" + train.start!.date);
  await day.locator("summary").filter({ hasText: train.journey!.service }).first().click();
  await expect(day).toContainText("Next pickup");
  await expect(day).toContainText("郑州东");
  await expect(day).toContainText("Target arrival");
  await day.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    await page.evaluate(() => document.fonts.ready);
    await day.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath("journey-" + width + ".png") });
  }
  await page.getByRole("button", { name: "Booking tools" }).click();
  for (const [button, fragment] of [["Save bookings offline", "Day by day"], ["Export to calendar", "BEGIN:VCALENDAR"]]) {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: button, exact: true }).click();
    const content = await readFile((await (await pending).path())!, "utf8");
    expect(content).toContain(fragment);
    expect(content).toContain("郑州东");
  }

  await page.goto(path);
  await page.getByRole("button", { name: /Before you go.*approval/i }).first().click();
  const task = page.getByRole("dialog", { name: "Edit to-do" });
  await task.getByLabel("Local due date").fill("2027-04-01");
  await task.getByLabel("Local deadline").fill("08:00");
  await task.getByLabel("Next action").fill("Call the coordinator");
  await task.getByRole("button", { name: "Save", exact: true }).click();
  await expect(task).toBeHidden();
  await expect.poll(async () => (await current()).todos.find((t) => t.nextAction === "Call the coordinator")?.due).toMatchObject({ date: "2027-04-01", time: "08:00", tz: "Asia/Shanghai" });
  await page.goto(path + "/todo");
  await expect(page.getByRole("heading", { name: /Blocked/ })).toBeVisible();
  await expect(page.getByText("Call the coordinator", { exact: true })).toBeVisible();

  const stay = original.items.find((i) => i.stay?.unit)!;
  await page.goto(path + "/item/" + stay.id);
  const when = page.locator("section").filter({ has: page.getByRole("heading", { name: "When", exact: true }) }).last();
  await when.getByRole("button", { name: "Edit" }).click();
  const visit = page.getByRole("dialog", { name: "When" });
  await visit.getByRole("button", { name: "Add planned arrival" }).click();
  await visit.getByLabel("Planned arrival date").fill("2027-04-12");
  await visit.getByLabel("Planned arrival time").fill("00:30");
  await visit.getByRole("button", { name: "Add planned departure" }).click();
  await visit.getByLabel("Planned departure time").fill("06:20");
  await visit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(visit).toBeHidden();
  await expect.poll(async () => (await current()).items.find((i) => i.id === stay.id)).toMatchObject({
    start: { date: "2027-04-11" },
    stay: { ...stay.stay, checkIn: { date: "2027-04-12", time: "00:30" }, checkOut: { date: "2027-04-13", time: "06:20" } },
  });

  await page.goto(path + "/item/" + train.id);
  const journey = page.locator("section").filter({ has: page.getByRole("heading", { name: "Journey", exact: true }) }).last();
  await journey.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Journey" });
  await editor.getByLabel("Where to meet").fill("PRIVATE_PICKUP");
  await editor.getByLabel("Transfer notes, luggage and exits").fill("PRIVATE_INSTRUCTIONS");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await page.reload();
  await expect(journey).toContainText("PRIVATE_PICKUP");
  await page.getByRole("button", { name: "Show to driver", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("郑州东");
  await page.keyboard.press("Escape");
  const link = await page.request.post("/api" + path + "/preview");
  expect(link.ok()).toBe(true);
  const { path: guidePath } = await link.json();
  const guest = await context.browser()!.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await guest.goto(new URL(guidePath, page.url()).href);
    await guest.emulateMedia({ media: "print" });
    await expect(guest.locator("body")).toContainText("郑州东");
    expect(await guest.content()).not.toMatch(/PRIVATE_PICKUP|PRIVATE_INSTRUCTIONS|person going/);
  } finally { await guest.close(); }

  await page.clock.setFixedTime(new Date("2027-04-18T09:20:00-07:00"));
  await page.goto(path);
  await expect(page.getByRole("region", { name: "Now", exact: true })).toContainText("ZZ805");
  await expect(page.getByText("Day 9 of 9")).toBeVisible();
  expect(errors).toEqual([]);
});
