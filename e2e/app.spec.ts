import AxeBuilder from "@axe-core/playwright";
import { type Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const PHONE = { width: 390, height: 844 };

async function join(page: Page, name = "Sam") {
  await page.goto("/t/guatemala/join");
  await page.getByLabel("Your first name").fill(name);
  await page.getByLabel("Passcode").fill("volcano");
  await page.getByRole("button", { name: "Join the trip" }).click();
  await page.waitForURL(/\/t\/guatemala$/);
}

const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name, exact: true });

test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

test("create a vacation with separate destination and home settings, then add a booked multi-night stay", async ({ page }) => {
  await page.goto("/?new=1");
  const box = page.getByRole("textbox", { name: "Tell the planner about your trip" });
  await box.fill("I'm Ana. I want a birthday getaway to Oaxaca, Mexico. I live in London and use GBP.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("log")).toContainText("What dates are you thinking");
  await expect(page.getByRole("button", { name: "Save trip", exact: true })).toBeDisabled();
  await box.fill("2027-03-01 to 2027-03-04, food and culture, please.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("button", { name: "Save trip", exact: true })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("log")).toContainText("What dates are you thinking");
  await page.getByRole("button", { name: "Save trip", exact: true }).click();
  await expect(page.getByText("Your trip is ready.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open your trip" }).click();
  await expect(page).toHaveURL(/\/t\/birthday-getaway-[a-f0-9]+\/plan$/);
  const tripPath = new URL(page.url()).pathname.replace(/\/plan$/, "");
  await page.getByRole("button", { name: "Add or ask", exact: true }).click();
  await page.getByRole("button", { name: "Add details manually" }).click();
  const sheet = page.getByRole("dialog", { name: "Add or ask", exact: true });
  await sheet.getByLabel("Title", { exact: true }).fill("Casa Oaxaca");
  await sheet.getByLabel("Kind", { exact: true }).selectOption("stay");
  await sheet.getByLabel("Day", { exact: true }).selectOption("2027-03-01");
  await expect(sheet.getByLabel("Kind", { exact: true })).toHaveValue("stay");
  await sheet.getByLabel("Check-in time").fill("15:00");
  await sheet.getByLabel("Check-out date").fill("2027-03-04");
  await sheet.getByLabel("Check-out time").fill("11:00");
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Reservation", { exact: true }).selectOption("booked");
  await sheet.getByLabel("Confirmation number (optional)").fill("CASA-123");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet).not.toBeVisible();
  await expect(page.locator("#day-2027-03-02")).toContainText("Casa Oaxaca");
  await expect(page.locator("#day-2027-03-03")).toContainText("Casa Oaxaca");
  await expect.poll(async () => (await (await page.request.get(`/api${tripPath}`)).json()).trip.items.length).toBe(3);
  await page.reload();
  const snapshot = await (await page.request.get(`/api${tripPath}`)).json();
  expect(snapshot.trip).toMatchObject({ destination: "Oaxaca, Mexico", homeCurrency: "GBP", currency: "MXN" });
  expect(snapshot.trip.items.find((item: { title: string }) => item.title === "Casa Oaxaca")).toMatchObject({ start: { date: "2027-03-01", time: "15:00" }, end: { date: "2027-03-04", time: "11:00" }, booking: { state: "booked", confirmation: "CASA-123" } });
  // On a phone, new trips start from the home page behind the logo; the trip's own + only adds to this trip.
  await page.getByRole("link", { name: "Voyroo home", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Tell the planner about your trip" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Birthday getaway/ })).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(accessibility.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("a dated plan can be saved as an undated idea", async ({ page }) => {
  await join(page);
  await page.getByRole("button", { name: "Add or ask", exact: true }).click();
  await page.getByRole("textbox", { name: "Add or ask", exact: true }).fill("dinner fri 7 at sabe rico");
  const sheet = page.getByRole("dialog", { name: "Add or ask", exact: true });
  await sheet.getByLabel("Day", { exact: true }).selectOption("");
  await expect(sheet.getByText("No day yet: saved to ideas")).toBeVisible();
  await sheet.getByLabel("Title", { exact: true }).fill("Dinner idea for later");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await tab(page, "Plan").click();
  await page.getByRole("navigation", { name: "Plan" }).getByRole("button", { name: "Ideas", exact: true }).click();
  await expect(page).toHaveURL(/\/plan\/ideas$/);
  await expect(page.getByRole("button", { name: /Dinner idea for later/ })).toBeVisible();
});

test("paste and review a plan offline, sync it, and avoid duplicate imports without AI", async ({ page, context }) => {
  await join(page);
  await tab(page, "Plan").click();
  const aiRequests: string[] = [];
  page.on("request", (request) => { if (/\/(chat|import)$/.test(new URL(request.url()).pathname)) aiRequests.push(request.url()); });
  const text = "Day 1\n09:00 Activity: Pasted walking tour\n15:00 Stay: Pasted guesthouse | end: day 3 11:00 | booked | confirmation: PASTE-123\nIdeas\nFood: Pasted cooking class";
  await page.getByRole("button", { name: "Paste a travel plan" }).click();
  await context.setOffline(true);
  let sheet = page.getByRole("dialog", { name: "Paste a travel plan" });
  await sheet.getByLabel("Your travel plan").fill(text);
  await sheet.getByRole("button", { name: "Review 3 items" }).click();
  const first = sheet.getByRole("region", { name: "Item 1", exact: true });
  await first.getByLabel("Time", { exact: true }).fill("10:30");
  await expect(sheet.getByRole("region", { name: "Item 2" }).getByLabel("Check-out date")).toHaveValue("2026-11-26");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await sheet.getByRole("button", { name: "Add 3 items to trip" }).click();
  await expect(sheet).not.toBeVisible();
  await expect(page.locator("#day-2026-11-24")).toContainText("Pasted guesthouse");
  await context.setOffline(false);
  await expect.poll(async () => {
    const body = await (await page.request.get("/api/t/guatemala")).json();
    return body.trip.items.filter((item: { title: string }) => item.title.startsWith("Pasted ")).length;
  }).toBe(3);
  await page.reload();
  await page.getByRole("button", { name: "Paste a travel plan" }).click();
  sheet = page.getByRole("dialog", { name: "Paste a travel plan" });
  await sheet.getByLabel("Your travel plan").fill(text.replace("09:00", "10:30"));
  await sheet.getByRole("button", { name: "Review 3 items" }).click();
  await expect(sheet.getByRole("button", { name: "Add 0 items to trip" })).toBeDisabled();
  await expect(sheet.getByText("Already on this trip.", { exact: false })).toHaveCount(3);
  expect(aiRequests).toEqual([]);
});

test("review a flight across time zones and uncheck repeated pasted lines", async ({ page }) => {
  await join(page);
  await tab(page, "Plan").click();
  await page.getByRole("button", { name: "Paste a travel plan" }).click();
  const sheet = page.getByRole("dialog", { name: "Paste a travel plan" });
  const flight = "2026-11-26 18:00 Flight: Pasted Tokyo to LA | end: 2026-11-26 11:00 | tz: Asia/Tokyo | end tz: America/Los_Angeles";
  await sheet.getByLabel("Your travel plan").fill(`${flight}\n${flight}`);
  await sheet.getByRole("button", { name: "Review 2 items" }).click();
  const first = sheet.getByRole("region", { name: "Item 1", exact: true });
  await expect(first.getByLabel("Departure time zone")).toHaveValue("Asia/Tokyo");
  await expect(first.getByLabel("Arrival time zone")).toHaveValue("America/Los_Angeles");
  await expect(sheet.getByText("Matches an earlier item", { exact: false })).toBeVisible();
  const save = sheet.getByRole("button", { name: "Add 1 items to trip" });
  await expect(save).toBeEnabled();
  await first.getByLabel("Arrival time zone").fill("Mars/Base");
  await expect(save).toBeDisabled();
  await first.getByLabel("Arrival time zone").fill("America/Los_Angeles");
  await save.click();
  await expect(sheet).not.toBeVisible();
  await expect.poll(async () => {
    const { trip } = await (await page.request.get("/api/t/guatemala")).json();
    return trip.items.filter((item: { title: string }) => item.title === "Pasted Tokyo to LA");
  }).toMatchObject([{ start: { tz: "Asia/Tokyo" }, end: { tz: "America/Los_Angeles" } }]);
});

test("the trip is private until you join", async ({ page }) => {
  await page.goto("/t/guatemala");
  await expect(page).toHaveURL(/\/join$/);
  await page.getByLabel("Your first name").fill("Eve");
  await page.getByLabel("Passcode").fill("wrong-code");
  await page.getByRole("button", { name: "Join the trip" }).click();
  await expect(page.getByText("That passcode doesn't match.")).toBeVisible();
});

for (const size of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
]) {
  test(`no sideways scrolling at ${size.width}px, on every tab`, async ({ page }) => {
    await page.setViewportSize(size);
    await join(page);
    for (const t of ["Today", "Plan", "To-do", "Trip"]) {
      await tab(page, t).click();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${t} at ${size.width}px`).toBeLessThanOrEqual(0);
    }
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`no serious accessibility problems on the main screens (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await join(page);
    for (const t of ["Today", "Plan", "To-do", "Trip"]) {
      await tab(page, t).click();
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.target}`), `${t} (${scheme})`).toEqual([]);
    }
  });
}

test("add a dinner by typing one line, see it on the plan, undo it", async ({ page }) => {
  await join(page);
  await page.getByRole("button", { name: "Add or ask" }).click();
  // The box is focused when the sheet opens: typing goes straight in.
  await page.keyboard.type("dinner fri 7 at sabe rico");
  await expect(page.getByText("Fri Nov 27, 7:00 PM")).toBeVisible();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Added “Dinner at Sabe Rico”" })).toBeVisible();
  await tab(page, "Plan").click();
  await expect(page.locator("#day-2026-11-27").getByText("Dinner at Sabe Rico", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#day-2026-11-27").getByText("Dinner at Sabe Rico", { exact: true })).toHaveCount(0);
});

test("an item page holds the reservation, contact and links", async ({ page }) => {
  await join(page);
  await tab(page, "To-do").click();
  const row = page.locator("li", { hasText: "Zip lining" });
  // The row says what it is (To book) and what you can do (Mark as booked): no button reads like a status.
  await expect(row.getByText("To book")).toBeVisible();
  await expect(row.getByRole("button", { name: "Booked", exact: true })).toHaveCount(0);
  await row.getByRole("button", { name: "Mark as booked" }).click();
  const sheet = page.getByRole("dialog", { name: /Mark Zip lining as booked/ });
  await sheet.getByLabel("Confirmation number (optional)").fill("ZIP-4421");
  await sheet.getByRole("button", { name: "Mark as booked" }).click();
  await tab(page, "Plan").click();
  await page.locator("#day-2026-11-26").getByRole("button", { name: /Zip lining/ }).click();
  await expect(page).toHaveURL(/\/item\/activity-zipline$/);
  await expect(page.getByRole("button", { name: "ZIP-4421" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Edit", exact: true }).nth(3).click();
  await page.getByLabel("WhatsApp").fill("+502 5555 1234");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("link", { name: "WhatsApp" }).first()).toHaveAttribute("href", "https://wa.me/50255551234");

  await page.getByLabel("Add a link").fill("https://www.instagram.com/reel/abc123/");
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.getByText("Instagram").first()).toBeVisible();
});

test("the assistant suggests places and asks before removing anything", async ({ page }) => {
  await join(page);
  await page.getByRole("button", { name: "Add or ask" }).click();
  await page.getByRole("button", { name: /Where should we eat/ }).click();
  // The first message compiles the chat route in dev: give it time.
  await expect(page.getByText("Test Café Uno")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Save idea" }).first().click();
  await expect(page.getByText("Saved to ideas")).toBeVisible();

  const box = page.getByLabel("Message the assistant");
  await box.fill("remove the cliff jumping");
  await box.press("Enter");
  await expect(page.getByText("Remove from the trip?")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Keep it as is" }).click();
  await expect(page.getByText("Left as it was.")).toBeVisible();
});

test("Ask Voyroo shares an approximate location only for the question it was attached to", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 14.556789, longitude: -90.733456, accuracy: 12 });
  await join(page);
  await tab(page, "Plan").click();
  await page.getByRole("button", { name: "Ask Voyroo", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Ask Voyroo" });
  const box = sheet.getByRole("textbox", { name: "Message the assistant" });
  const locate = sheet.getByRole("button", { name: "Use my location" });
  const send = sheet.getByRole("button", { name: "Send", exact: true });
  async function sendAndRead() {
    const request = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/t/guatemala/chat" && r.method() === "POST");
    await send.click();
    return (await request).postDataJSON();
  }

  const firstRequest = page.waitForRequest("**/api/t/guatemala/chat");
  await sheet.getByRole("button", { name: "What’s next?" }).click();
  const first = (await firstRequest).postDataJSON();
  expect(first).not.toHaveProperty("location");
  expect(first.context.timeZone).toBe(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
  await locate.click();
  await expect(sheet.getByRole("status", { name: "Location status" })).toContainText("Location ready");
  await box.fill("Where can I buy groceries near me?");
  const nearby = await sendAndRead();
  expect(nearby.location).toMatchObject({ latitude: 14.557, longitude: -90.733, accuracy: 100, timestamp: expect.any(Number) });
  expect(JSON.stringify(nearby.messages)).not.toContain("14.557");
  await box.fill("How much free time do we have?");
  expect(await sendAndRead()).not.toHaveProperty("location");

  await locate.click();
  await sheet.getByRole("button", { name: "Remove location" }).click();
  await box.fill("Look near Antigua's central market instead.");
  expect(await sendAndRead()).not.toHaveProperty("location");
});

test("a traveler can ask about a named area after denying location", async ({ page, context }) => {
  await join(page);
  const cdp = await context.newCDPSession(page);
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  await cdp.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "denied", origin: new URL(page.url()).origin, browserContextId: targetInfo.browserContextId });
  await page.getByRole("button", { name: "Ask Voyroo", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Ask Voyroo" });
  await sheet.getByRole("button", { name: "Use my location" }).click();
  await expect(sheet.getByRole("status", { name: "Location status" })).toContainText("type a place name");
  await sheet.getByRole("textbox", { name: "Message the assistant" }).fill("Where should we eat near Antigua's main square?");
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  await expect(sheet.getByText("Test Café Uno")).toBeVisible();
});

test("a live place answer displays Google Maps sources and the related Google search", async ({ page }) => {
  await join(page);
  const maps = "https://maps.google.com/?cid=123";
  const web = "https://example.org/antigua-market";
  const search = "https://www.google.com/search?q=Antigua+market";
  const events = [
    { type: "start", messageId: "market-answer" },
    { type: "text-start", id: "answer" },
    { type: "text-delta", id: "answer", delta: "The market is close to the square." },
    { type: "text-end", id: "answer" },
    { type: "source-url", sourceId: "place", url: maps, title: "Antigua Market" },
    { type: "source-url", sourceId: "web", url: web, title: "Market hours" },
    { type: "data-grounding", data: {
      sources: [{ kind: "maps", url: maps, title: "Antigua Market" }, { kind: "web", url: web, title: "Market hours" }],
      searchEntryPoint: `<div class="container"><a class="chip" href="${search}">Find Antigua markets</a></div>`,
    } },
    { type: "finish", finishReason: "stop" },
  ];
  await page.route("**/api/t/guatemala/chat", (route) => route.fulfill({
    headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
    body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n",
  }));
  await page.getByRole("button", { name: "Ask Voyroo", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Ask Voyroo" });
  await sheet.getByRole("textbox", { name: "Message the assistant" }).fill("Where can we get groceries in Antigua?");
  await sheet.getByRole("button", { name: "Send", exact: true }).click();
  await expect(sheet.getByText("The market is close to the square.")).toBeVisible();
  await expect(sheet.getByRole("link", { name: /Antigua Market/i }).and(sheet.locator(`a[href="${maps}"]`))).toHaveCount(1);
  await expect(sheet.getByText("Google Maps", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Market hours" })).toHaveAttribute("href", web);
  await expect(sheet.getByRole("link", { name: "Find Antigua markets" })).toHaveAttribute("href", search);
});

test("Back from an item page returns to the plan", async ({ page }) => {
  await join(page);
  await tab(page, "Plan").click();
  await page.getByRole("button", { name: /Acatenango overnight hike/ }).first().click();
  await expect(page.getByRole("heading", { name: /Acatenango/ })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/plan$/);
});

test("a saved post shows as a picture in Plan, Posts and opens in its own player", async ({ page }) => {
  await join(page);
  // Embedded players and pictures load from other sites; don't wait on them.
  await page.goto("/t/guatemala/item/activity-zipline", { waitUntil: "domcontentloaded" });
  // Typed before the page finished loading, the link isn't seen: type it again until Add wakes up.
  await expect(async () => {
    await page.getByLabel("Add a link").fill("");
    await page.getByLabel("Add a link").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await expect(page.getByRole("button", { name: "Add", exact: true }).first()).toBeEnabled({ timeout: 1000 });
  }).toPass();
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.getByRole("region", { name: "Saved posts" }).getByRole("button", { name: /^YouTube/ })).toBeVisible({ timeout: 15_000 });

  await page.goto("/t/guatemala/plan/posts", { waitUntil: "domcontentloaded" });
  const tile = page.getByRole("button", { name: /^YouTube.*saved to Zip lining/ });
  await expect(tile).toBeVisible();
  await tile.click();
  // Where it sits in the grid depends on what else is saved; any position is fine.
  const viewer = page.getByRole("dialog", { name: /^YouTube \d+ of \d+$/ });
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('iframe[src*="youtube-nocookie.com/embed/dQw4w9WgXcQ"]')).toBeVisible();
  await expect(viewer.getByRole("link", { name: "Open in YouTube" })).toHaveAttribute("href", /dQw4w9WgXcQ/);
});

test("reads up to ten booking screenshots at once and records each", async ({ page }) => {
  await join(page);
  await page.getByRole("button", { name: "Add or ask" }).click();
  // Twelve tiny pictures: the first ten are read, and the app says so about the other two.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  const files = Array.from({ length: 12 }, (_, i) => ({ name: `booking-${i + 1}.png`, mimeType: "image/png", buffer: png }));
  await page.locator('dialog[open] input[type="file"]').setInputFiles(files);
  await expect(page.getByText("Reading the first 10. Add the other 2 after.")).toBeVisible();
  const list = page.getByRole("region", { name: "Screenshots" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  await expect(list.getByText("Read 10 screenshots")).toBeVisible({ timeout: 60_000 });
  await expect(list.getByText(/Added “Test Posada \d+”/)).toHaveCount(10);
  await expect(list.getByRole("button", { name: "Open Test Posada 1", exact: true })).toBeVisible();
});

test("an edit the server holds back for confirmation waits on screen, survives a reload, and saves once confirmed", async ({ page }) => {
  await join(page);
  let first = true;
  const sent: { confirmed?: boolean }[] = [];
  await page.route("**/api/t/guatemala/ops", async (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    // As if someone booked what this edit touches while it was on its way.
    if (first && !body.confirmed) {
      first = false;
      return route.fulfill({ status: 428, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Someone booked this meanwhile.", needsConfirmation: true }) });
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "Add or ask" }).click();
  await page.keyboard.type("dinner fri 8 at casa heldback");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const held = page.getByRole("region", { name: "Edits that need a look" });
  await expect(held.getByText(/needs a confirmation\. Someone booked this meanwhile\./)).toBeVisible();
  await page.reload();
  await expect(held.getByText(/needs a confirmation/)).toBeVisible();
  await held.getByRole("button", { name: "Confirm" }).click();
  await expect(held).toHaveCount(0);
  await expect.poll(async () => {
    const body = await (await page.request.get("/api/t/guatemala")).json();
    return body.trip.items.some((item: { title: string }) => /heldback/i.test(item.title));
  }).toBe(true);
  expect(sent.at(-1)?.confirmed).toBe(true);
});

test("an edit that hits server errors is kept and retried until it saves", async ({ page }) => {
  await join(page);
  let failures = 2;
  await page.route("**/api/t/guatemala/ops", async (route) => {
    if (failures-- > 0) return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Server trouble." }) });
    return route.continue();
  });
  await page.getByRole("button", { name: "Add or ask" }).click();
  await page.keyboard.type("dinner sat 7 at casa retried");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 edit waiting to sync." })).toBeVisible();
  await expect.poll(async () => {
    const body = await (await page.request.get("/api/t/guatemala")).json();
    return body.trip.items.some((item: { title: string }) => /retried/i.test(item.title));
  }, { timeout: 30_000 }).toBe(true);
  await expect(page.getByRole("status").filter({ hasText: "waiting to sync" })).toHaveCount(0);
});

test("the trip map pins every placed item, filters by day, and places the rest", async ({ page, context }) => {
  // Pins need no tiles: keep the tests off OpenFreeMap. The geocoder is the server's stub (GEOCODER=stub).
  await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
  await page.setViewportSize({ width: 1280, height: 900 });
  await join(page);
  await tab(page, "Plan").click();
  await page.getByRole("navigation", { name: "Plan" }).getByRole("button", { name: "Map", exact: true }).click();
  await expect(page).toHaveURL(/\/plan\/map$/);
  const map = page.getByRole("region", { name: "Trip map", exact: true });
  await map.scrollIntoViewIfNeeded();
  // The backfill places the seed trip's items (and anything earlier tests added); undecided places are left over.
  await expect(map.getByText(/^\d{2,} places on the map/)).toBeVisible({ timeout: 30_000 });
  await expect(map.locator(".maplibregl-canvas")).toBeVisible({ timeout: 30_000 });
  const missing = map.getByRole("region", { name: "No location yet" });
  await expect(missing.getByText("Transfer from GUA after landing")).toBeVisible();
  await expect(missing.getByText(/Couldn't find “Seattle” on the map/)).toBeVisible();

  // A day: its stops numbered in order, with the route drawn between them.
  await map.getByRole("button", { name: "Thu 26", exact: true }).click();
  await expect(map.getByRole("button", { name: "Thu 26", exact: true })).toHaveAttribute("aria-pressed", "true");
  const first = map.getByRole("button", { name: /^1\. 10 AM · Check out: Lumina/ });
  await expect(first).toBeVisible();
  await expect(map.locator("[data-route-stops]")).toHaveAttribute("data-route-stops", /^[2-9]$/);

  // Tap a pin: a card with the time, status, directions and the item; Escape returns to the pin.
  await first.click();
  const card = map.getByRole("region", { name: "Selected place" });
  await expect(card.getByRole("heading", { name: "Check out: Lumina, AMATE Atitlán (Airbnb)" })).toBeFocused();
  await expect(card.getByText("Thu Nov 26, 10:00 AM")).toBeVisible();
  await expect(card.getByText("Booked")).toBeVisible();
  await expect(card.getByRole("link", { name: "Directions" })).toHaveAttribute("href", /destination=14\.72459%2C-91\.25913/);
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(first).toBeFocused();

  // The list says the same thing as the map, for anyone who can't use the map.
  await map.getByText("List of places").click();
  await map.getByRole("list", { name: "On the map" }).getByRole("button", { name: /Jet skiing/ }).click();
  await expect(card.getByRole("heading", { name: "Jet skiing" })).toBeVisible();
  await card.getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(/\/item\/activity-jet-ski$/);
  await page.goBack();

  // An address typed for something not on the map is found when it's saved, in the same change.
  await map.getByRole("button", { name: "All", exact: true }).click();
  await missing.getByRole("listitem").filter({ hasText: "Transfer from GUA after landing" }).getByRole("button", { name: "Add address" }).click();
  const sheet = page.getByRole("dialog", { name: "Where is Transfer from GUA after landing?" });
  await sheet.getByLabel("Address or Google Maps link").fill("Antigua Guatemala");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(missing.getByText("Transfer from GUA after landing")).toHaveCount(0);
  await expect.poll(async () => (await (await page.request.get("/api/t/guatemala")).json()).trip.items.find((i: { id: string }) => i.id === "transfer-arrival").place).toMatchObject({ address: "Antigua Guatemala", lat: 14.55861, lng: -90.73437 });

  // Or a pin dropped by hand, full screen.
  await missing.getByRole("listitem").filter({ hasText: "Arrival night hotel" }).getByRole("button", { name: "Drop a pin" }).click();
  const full = page.getByRole("dialog", { name: "Trip map" });
  await full.getByRole("button", { name: "Put the pin here" }).click({ timeout: 30_000 });
  await expect(page.getByRole("status").filter({ hasText: "Pinned Arrival night hotel (name TBD) on the map" })).toBeVisible();
  await expect.poll(async () => (await (await page.request.get("/api/t/guatemala")).json()).trip.items.find((i: { id: string }) => i.id === "lodging-nov24").place?.lat).toEqual(expect.any(Number));
  // Escape steps back one thing at a time: the new pin's card, then the full-screen map.
  await expect(full.getByRole("region", { name: "Selected place" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(full.getByRole("region", { name: "Selected place" })).toHaveCount(0);
  await expect(full).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(full).toHaveCount(0);

  // Offline, everything already on the phone still shows: the pins and the list.
  await context.setOffline(true);
  await tab(page, "Today").click();
  await tab(page, "Plan").click();
  await page.getByRole("navigation", { name: "Plan" }).getByRole("button", { name: "Map", exact: true }).click();
  await map.scrollIntoViewIfNeeded();
  await expect(map.locator(".map-pin").first()).toBeVisible({ timeout: 15_000 });
  await expect(map.getByText(/^\d+ places on the map/)).toBeVisible();
  await context.setOffline(false);

  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((t) => localStorage.setItem("trip-theme", t), theme);
    await page.reload();
    await map.scrollIntoViewIfNeeded();
    await expect(map.locator(".map-pin").first()).toBeVisible({ timeout: 30_000 });
    await map.locator(".map-pin button").first().click();
    const r = await new AxeBuilder({ page }).include(".itinerary-view").withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.target}`), `map (${theme})`).toEqual([]);
  }
});
