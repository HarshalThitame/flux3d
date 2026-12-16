import { expect, test } from "@playwright/test";

test("material weight stays in sync with the printer time example", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "flux3d_cookie_consent_v1",
      JSON.stringify({ essential: true, analytics: false, marketing: false }),
    );
  });
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /3D printing prices/i,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);

  const weight = page.getByLabel("Example weight in grams");
  if (!(await weight.count())) {
    await expect(page.getByText(/Live rates are unavailable/)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Request prices" }),
    ).toHaveAttribute("href", "/contact");
    return;
  }

  const comparison = page.getByLabel("Comparison weight in grams");
  await expect
    .poll(
      async () => {
        await weight.fill("100");
        return comparison.inputValue();
      },
      { timeout: 10000 },
    )
    .toBe("100");
  await page.getByRole("link", { name: "Compare rates" }).click();
  await expect(page.getByLabel("Comparison weight in grams")).toHaveValue(
    "100",
  );
  const row = page.locator("#material-rates tbody tr").first();
  const cells = row.locator("td");
  const amount = (text: string) => Number(text.replace(/[₹,]/g, ""));
  const rate = amount(await cells.nth(2).innerText());
  await expect(page.locator("main output")).toHaveText(
    await cells.last().innerText(),
  );
  expect(amount(await cells.last().innerText())).toBeCloseTo(100 * rate, 2);

  const hourly = await cells.nth(1).innerText();
  if (hourly !== "On request") {
    await page.getByLabel("Example printer time").selectOption("3");
    await page.getByLabel("Comparison weight in grams").fill("50");
    await expect(weight).toHaveValue("50");
    const total = page.locator("#material-rates dd").last();
    expect(amount(await total.innerText())).toBeCloseTo(
      50 * rate + 3 * amount(hourly),
      2,
    );
  }
});
