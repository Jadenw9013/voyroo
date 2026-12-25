import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";
import { sampleJourney } from "../src/domain/planImport.fixture";
import type { Trip } from "../src/domain/types";
import { createImportedTrip } from "./import-review";

test("review is readable on phones, keeps edits through reload and never sends a paste to the model", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 800 });
  const model: string[] = [];
  page.on("request", req => { if (new URL(req.url()).pathname === "/api/planner" && req.method() === "POST") model.push(req.url()); });
  await page.goto("/?new=1");
  await page.getByRole("textbox", { name: "Tell the planner about your trip" }).fill(sampleJourney);
  await page.getByRole("button", { name: "Send message" }).click();
  const sheet = page.getByRole("dialog", { name: "Paste an itinerary" });
  await expect(sheet.getByLabel("Your travel plan")).toHaveValue(sampleJourney);
  await sheet.getByRole("button", { name: /^Review \d+ items$/ }).click();
  await sheet.getByLabel("Your first name").fill("Ana");
  await expect(sheet.getByText("9 days · 3 stays · 4 flights · 2 trains")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Create trip" })).toBeEnabled();
  await sheet.getByText(/^Trip details ·/).click();
  await sheet.getByLabel("Trip name").fill("Spring circuit edited");
  await sheet.getByRole("button", { name: "Save draft" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Paste an itinerary" }).click();
  await sheet.getByText(/^Trip details ·/).click();
  await expect(sheet.getByLabel("Trip name")).toHaveValue("Spring circuit edited");
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await sheet.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }
  const violations = (await new AxeBuilder({ page }).include('dialog[open]').withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations;
  expect(violations.map(v => v.id)).toEqual([]);
  expect(model).toEqual([]);
});

test("creates from source, reloads, reimports twice, moves only one optional activity and undoes it", async ({ page }) => {
  test.setTimeout(120_000);
  const id = await createImportedTrip(page);
  const current = async (): Promise<Trip> => (await (await page.request.get("/api/t/" + id)).json()).trip;
  await page.reload();
  const original = await current();
  expect(original.people).toEqual(["Ana"]);
  expect(original.plannedCount).toEqual(7);
  expect(original.items.filter(i => i.kind === "flight")).toHaveLength(4);
  expect(original.items.filter(i => i.journey?.mode === "train")).toHaveLength(2);
  expect(original.estimates).toHaveLength(13);
  for (let round = 0; round < 2; round++) {
    await page.getByRole("button", { name: "Paste a travel plan", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Paste a travel plan" });
    if (await sheet.getByRole("button", { name: "Edit pasted text" }).isVisible()) await sheet.getByRole("button", { name: "Edit pasted text" }).click();
    await sheet.getByLabel("Your travel plan").fill(sampleJourney);
    await sheet.getByRole("button", { name: /^Review \d+ items$/ }).click();
    await expect(sheet.getByRole("button", { name: "Add 0 items to trip" })).toBeDisabled();
    await sheet.getByRole("button", { name: "Close", exact: true }).click();
    await page.reload();
  }
  const before = await current();
  expect(before.items).toEqual(original.items);
  const photo = before.items.find(i => i.maybe)!;
  await page.getByRole("button", { name: "Ask Voyroo", exact: true }).first().click();
  const assistant = page.getByRole("dialog", { name: "Ask Voyroo" });
  await assistant.getByRole("textbox", { name: "Message the assistant" }).fill("Move just the shoot one hour earlier.");
  await assistant.getByRole("button", { name: "Send", exact: true }).click();
  await expect(assistant.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  const after = await current();
  expect(after.items.find(i => i.id === photo.id)).toMatchObject({ start: { time: "14:15" }, end: { time: "18:15" } });
  expect(after.items.filter(i => i.id !== photo.id)).toEqual(before.items.filter(i => i.id !== photo.id));
  expect(after.estimates).toEqual(before.estimates);
  await assistant.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await current()).items).toEqual(before.items);
});

test("a paste only changes the shared assumptions selected during review", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const id = await createImportedTrip(page);
  await page.getByRole("button", { name: "Paste a travel plan", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Paste a travel plan" });
  await sheet.getByLabel("Your travel plan").fill("# Spring | 8 people\nFour weekdays off");
  await sheet.getByRole("button", { name:"Review trip details" }).click();
  await expect(sheet.getByText("Proposed · 8")).toBeVisible();
  const guests = sheet.getByRole("checkbox", { name: "Update planned travelers" });
  await expect(guests).not.toBeChecked();
  await expect(sheet.getByRole("checkbox", { name:"Update weekdays off" })).not.toBeChecked();
  await guests.check();
  await sheet.getByRole("button", { name: "Apply 1 change", exact:true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => {
    const { trip } = await (await page.request.get("/api/t/" + id)).json() as { trip: Trip };
    return [trip.plannedCount, trip.ptoDays, trip.people.length];
  }).toEqual([8, 5, 1]);
});
