import { test, expect } from "@playwright/test";

test("filament examples, project filters and cost comparison", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "flux3d_cookie_consent_v1",
      JSON.stringify({ essential: true, analytics: false, marketing: false }),
    ),
  );
  await page.goto("/materials");
  await expect(page.locator("main h2").first().locator("..")).toHaveCSS(
    "opacity",
    "1",
    { timeout: 15000 },
  );
  const brands = page.getByRole("group", { name: "Filament examples" });
  const spools = page.locator(
    'main section:first-child img[alt$="filament spool"]',
  );
  await expect(spools).toHaveCount(4);
  const firstSpool = await spools.first().elementHandle();
  for (const [brand, name] of [
    ["Numakers", "PLA+"],
    ["ELEGOO", "PETG"],
    ["SUNLU", "Silk PLA"],
    ["Bambu Lab", "PLA"],
  ]) {
    await brands.getByRole("button", { name: new RegExp(brand) }).click();
    await expect(page.locator("main h2").first()).toHaveText(name);
    await expect(
      page.getByRole("img", { name: new RegExp(brand + ".*filament spool") }),
    ).toHaveCount(1);
    expect(await firstSpool?.evaluate((img) => img.isConnected)).toBe(true);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  await page
    .getByRole("link", { name: "Material guide", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Flexible", exact: true }).click();
  await expect(page.locator("#guide article")).toHaveCount(1);
  await expect(page.locator("#guide h3")).toHaveText("TPU");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator("#guide article")).toHaveCount(7);
  await page.getByLabel("Print weight in grams").fill("125");
  const row = page
    .locator("#compare b")
    .filter({ hasText: /^PLA$/ })
    .locator("..");
  const amount = (text: string) => Number(text.replace(/[^0-9.]/g, ""));
  const rate = amount(await row.locator("span").innerText());
  expect(amount(await row.locator("strong").innerText())).toBeCloseTo(
    rate * 125,
    2,
  );
});
