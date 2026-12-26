import { expect, test } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";

test("a guest can explore the map, jump to the right scene and recover from broken images", async ({
  page,
  browser,
  baseURL,
}) => {
  const res = await page.request.post("/api/trips", {
    data: {
      name: "Krabi by sea",
      destination: "Krabi, Thailand",
      startDate: "2031-02-09",
      endDate: "2031-02-15",
      tz: "Asia/Bangkok",
      currency: "THB",
      me: "Jamie",
      passcode: "sample-only",
    },
  });
  expect(res.ok()).toBe(true);
  const root = "/api/t/" + (await res.json()).id;
  const ops = [
    "Bag drop",
    "Sunset at Ao Nang Beach",
    "Hong Islands by longtail boat",
    "Railay Beach",
    "Kayaking at Ao Thalane",
    "Phuket Old Town walk",
    "Cooking class",
  ].map((title, i) => ({
    op: "item.add",
    item: {
      id: "stop" + i,
      title,
      kind: "activity",
      notes: "NEVER-SHARE-THIS",
      start: { date: "2031-02-" + String(9 + i).padStart(2, "0"), time: i === 1 ? "17:30" : "10:00" },
    },
  }));
  expect((await page.request.post(root + "/ops", { data: { ops } })).ok()).toBe(true);
  const link = await page.request.post(root + "/preview");
  expect(link.ok()).toBe(true);
  const path = (await link.json()).path + "#slideshow";
  const guest = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const view = await guest.newPage();
    const out = process.env.VOYROO_STORY_SHOTS;
    const capture = async (name: string) => {
      await view.evaluate(() => document.fonts.ready);
      const frame = view.locator(".folio");
      expect(await frame.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const next = viewer.getByRole("button", { name: "Next slide" });
      await expect(next).toBeInViewport();
      if (out) await view.screenshot({ path: out + "/" + name + ".jpg", quality: 88, animations: "disabled" });
    };
    await view.route("**/api/photo?*", (route) => route.fulfill({ status: 204 }));
    // Block before navigation so the one-slide preloader cannot warm the image cache.
    await view.route("**/places/railay.jpg", (route) => route.abort());
    const response = await view.goto(path);
    expect(await response!.text()).not.toContain("NEVER-SHARE-THIS");
    const viewer = view.getByRole("dialog", { name: "Trip slideshow" });
    await expect(viewer).toBeVisible();
    const photo = viewer.locator("img.folio-photo");
    const heading = viewer.getByRole("heading", { level: 2 });
    await expect(photo).toHaveAttribute("src", "/places/krabi.jpg");
    await expect(photo).toHaveCSS("opacity", "1");
    await capture("cover-phone");
    await viewer.getByRole("button", { name: "Open trip map" }).click();
    const map = viewer.getByRole("img", { name: /Map of/ });
    await expect(map).toBeVisible();
    await expect(viewer.getByRole("link", { name: "Map credits" })).toBeVisible();
    await expect(viewer).not.toContainText("Bag drop");
    await expect(viewer.getByRole("button", { name: /Hong Island/ })).toBeVisible();
    await capture("map-phone");
    await viewer.getByRole("button", { name: /Hong Island/ }).click();
    await expect(heading).toHaveText("Hong Islands by longtail boat");
    await expect(photo).toHaveAttribute("src", "/places/hong-island.jpg");
    await expect(photo).toHaveCSS("opacity", "1");
    await capture("island-phone");
    const a11y = await new AxeBuilder({ page: view })
      .include(".trip-slides-viewer")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(a11y.violations.filter((v) => ["serious", "critical"].includes(v.impact || "")).map((v) => v.id)).toEqual([]);
    await viewer.getByRole("button", { name: "Show on map" }).click();
    await expect(map).toHaveAttribute("aria-label", /Hong Island \(highlighted\)/);
    await viewer.getByRole("button", { name: "Show photo" }).click();
    await expect(photo).toHaveCSS("opacity", "1");
    await view.setViewportSize({ width: 1350, height: 820 });
    await capture("island-desktop");
    await view.keyboard.press("Home");
    await expect(photo).toHaveCSS("opacity", "1");
    await capture("cover-desktop");
    await view.keyboard.press("ArrowRight");
    await expect(viewer.getByRole("link", { name: "Map credits" })).toBeVisible();
    await capture("map-desktop");
    await viewer.getByRole("button", { name: /Railay Beach/ }).click();
    await expect(heading).toHaveText("Railay Beach");
    await expect(map).toHaveAttribute("aria-label", /Railay Beach \(highlighted\)/);
    await expect(photo).toHaveCount(0);
    await capture("map-recovery");
    await view.keyboard.press("End");
    await view.keyboard.press("ArrowLeft");
    await expect(heading).toHaveText("Cooking class");
    await expect(viewer.locator(".folio-calendar")).toBeVisible();
    await view.setViewportSize({ width: 320, height: 580 });
    await capture("no-pin");
    for (const [width, height, zoom] of [
      [320, 640, 200],
      [390, 844, 150],
      [720, 450, 200],
      [844, 390, 100],
    ]) {
      await view.setViewportSize({ width, height });
      await view.evaluate((value) => {
        document.documentElement.style.fontSize = value + "%";
      }, zoom);
      expect(await viewer.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      for (const name of ["Open trip map", "Copy link", "Close slideshow", "Previous slide", "Next slide"]) {
        await expect(viewer.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 0.99 });
      }
    }
    await view.keyboard.press("Home");
    await view.route("**/places/krabi.jpg", (route) => route.abort());
    await view.reload();
    await expect(map).toBeVisible();
    await expect(heading).toHaveText("Krabi by sea");
    await viewer.getByRole("button", { name: "Close slideshow" }).click();
    await expect(viewer).toHaveCount(0);
  } finally {
    await guest.close();
  }
});
