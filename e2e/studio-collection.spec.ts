import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "flux3d_cookie_consent_v1",
      JSON.stringify({ essential: true, analytics: false, marketing: false }),
    );
  });
});

for (const route of ["gallery", "blog"]) {
  test(`${route} keeps the active feature visible and supports filtering`, async ({
    page,
  }) => {
    if (page.viewportSize()!.width >= 1000)
      await page.setViewportSize({ width: 1400, height: 880 });
    await page.goto("/" + route);
    const stage = page.locator(".story-panel");
    await expect(stage).toBeInViewport();
    await expect(stage.locator(".story-copy > div")).toHaveCSS("opacity", "1", {
      timeout: 15000,
    });
    const title = stage.getByRole("heading");
    const first = await title.innerText();
    if (await stage.getByRole("button", { name: "Next feature" }).count()) {
      const pinned = await page
        .locator(".story-track")
        .evaluate(
          (track) =>
            track.getBoundingClientRect().height > innerHeight * 1.5 &&
            innerWidth >= 900,
        );
      if (pinned) {
        await page.locator(".story-track").evaluate((track) => {
          window.scrollTo(
            0,
            track.getBoundingClientRect().top + scrollY + innerHeight * 0.55,
          );
        });
        await expect(title).not.toHaveText(first);
        await expect(title).toBeInViewport();
      } else {
        await stage.getByRole("button", { name: "Next feature" }).click();
        await expect(title).not.toHaveText(first);
      }
    }
    if (route === "gallery") {
      await stage.getByRole("button", { name: "View project" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    } else {
      await expect(
        stage.getByRole("link", { name: "Read article" }),
      ).toHaveAttribute("href", /^\/blog\/.+/);
    }
    await page.locator(".story-skip").click();
    const cards = page.locator(".library-grid h3");
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    await page.getByRole("searchbox").fill("unmatched-topic-94762");
    await expect(cards).toHaveCount(0);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(cards).toHaveCount(count);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  });
}
