import { expect, type Page } from "@playwright/test";
import { sampleJourney } from "../src/domain/planImport.fixture";

/** Exercise the real source, review and create boundaries. Keep the caller's
 * browser context so the same helper works for signed-in owners and guests. */
export async function createImportedTrip(page: Page, source = sampleJourney): Promise<string> {
  await page.goto("/?new=1");
  await page.getByRole("button", { name: "Paste an itinerary", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Paste an itinerary" });
  await sheet.getByLabel("Your travel plan").fill(source);
  await sheet.getByRole("button", { name: /^Review \d+ items$/ }).click();
  const name = sheet.getByLabel("Your first name");
  if (await name.isVisible()) await name.fill("Ana");
  const save = sheet.getByRole("button", { name: "Create trip", exact: true });
  await expect(save).toBeEnabled();
  await save.click();
  const open = sheet.getByRole("link", { name: "Open your trip" });
  await expect(open).toBeVisible({ timeout: 25_000 });
  const id = (await open.getAttribute("href"))!.split("/")[2];
  await open.click();
  await page.waitForURL("**/t/" + id + "/plan");
  await page.locator('html[data-hydrated="true"]').waitFor({ state: "attached" });
  return id;
}
