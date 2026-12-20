import { expect, test } from "./fixtures";

test.use({ viewport: { width: 390, height: 650 }, hasTouch: true, isMobile: true });

test("one-tap questions keep the current stop and date, and respect drafts when reopening the chat", async ({ page }, info) => {
  await page.goto("/t/guatemala/join");
  await page.getByLabel("Your first name").fill("Sam");
  await page.getByLabel("Passcode").fill("volcano");
  await page.getByRole("button", { name: "Join the trip" }).click();
  await page.waitForURL(/\/t\/guatemala$/);

  const button = page.getByRole("button", { name: "Ask Voyroo", exact: true });
  const chat = page.getByRole("dialog", { name: "Ask Voyroo" });
  const field = chat.getByRole("textbox", { name: "Message the assistant" });
  const followUps = chat.getByRole("group", { name: "Quick questions" });
  const request = () => page.waitForRequest("**/api/t/guatemala/chat");
  await page.goto("/t/guatemala/item/activity-zipline", { waitUntil: "domcontentloaded" });
  await button.click();
  const suggestions = chat.getByRole("region", { name: "Suggested questions" });
  await expect(suggestions.getByRole("heading", { name: "Zip lining" })).toBeVisible();
  await expect(chat.getByRole("button", { name: "Record voice" })).toBeInViewport();
  await expect(field).not.toBeFocused();
  await page.screenshot({ path: info.outputPath("stop-questions.png") });
  const first = request();
  await suggestions.getByRole("button", { name: "Where can we eat near this stop?" }).click();
  const message = (await first).postDataJSON();
  expect(message.context.itemId).toBe("activity-zipline");
  expect(message).not.toHaveProperty("location");
  await expect(chat.getByText("Test Café Uno")).toBeVisible({ timeout: 20_000 });
  await expect(followUps).toBeVisible();
  await chat.getByRole("button", { name: "Close", exact: true }).click();
  await button.click();
  await expect(followUps).toBeInViewport();
  await field.fill("Keep this draft");
  await expect(followUps).toBeHidden();
  await expect(field).toHaveValue("Keep this draft");
  await field.fill("");
  const next = request();
  await followUps.getByRole("button", { name: /Directions/ }).click();
  expect((await next).postDataJSON().context.itemId).toBe("activity-zipline");
  await expect(followUps).toBeVisible();
  await chat.getByRole("button", { name: "New conversation" }).click();
  await expect(suggestions).toBeVisible();
  await expect(chat.getByText("Test Café Uno")).toHaveCount(0);

  await page.goto("/t/guatemala/day/2026-11-26");
  await button.click();
  const day = request();
  await suggestions.getByRole("button", { name: "What’s on for Thu Nov 26?" }).click();
  expect((await day).postDataJSON().context).toMatchObject({ day: "2026-11-26", itemId: null });
  await expect(followUps).toBeVisible();
  await page.goto("/t/guatemala/expenses");
  await button.click();
  await expect(suggestions.getByRole("button", { name: "Who owes whom for this trip?" })).toBeVisible();
});
