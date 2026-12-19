import { expect, test } from "@playwright/test";

test.describe("Flux3D homepage", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "flux3d_cookie_consent_v1",
        JSON.stringify({ essential: true, analytics: false, marketing: false }),
      );
    });
    await page.goto("/");
  });

  test("opens on the X2D and fits the viewport", async ({ page }) => {
    await expect(
      page.getByRole("heading", { level: 1, name: /custom 3d printing/i }),
    ).toBeInViewport();
    const quote = page.getByRole("link", {
      name: "Get Instant Quote",
      exact: true,
    });
    await expect(quote).toBeInViewport();
    await expect(quote).toHaveAttribute("href", "/instant-quote");
    await quote.click({ trial: true });
    await page.getByRole("button", { name: "Coral", exact: true }).click();
    const teal = page.getByRole("button", { name: "Turquoise", exact: true });
    await teal.click();
    const zoom = page.getByRole("button", { name: "Inspect print" });
    await zoom.click();
    await expect(zoom).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".studio-loupe")).toBeVisible();
    await expect(teal).toHaveAttribute("aria-pressed", "true");
    const image = page.getByRole("img", {
      name: /Bambu Lab X2D with a turquoise/i,
    });
    await expect(image).toBeInViewport();
    await expect
      .poll(() =>
        image.evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await expect(
      page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name: "Get a quote", exact: true }),
    ).toHaveAttribute("href", "/instant-quote");
  });

  test("desktop navigation stays centred and clear of the cart controls", async ({
    page,
  }) => {
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    for (const width of [1024, 1366, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const name of [
        "Home",
        "Services",
        "3D Shop",
        "Pricing",
        "Materials",
        "Gallery",
        "Blog",
        "Custom print cart",
        "3D Shop Cart",
        "WhatsApp",
        "Get a quote",
        "Log In",
      ]) {
        await expect(
          nav.getByRole("link", { name, exact: true }),
        ).toBeInViewport();
      }
      const layout = await nav.evaluate((el) => {
        const links = el
          .querySelector(".navbar-link-cluster")!
          .getBoundingClientRect();
        const actions = el
          .querySelector(".navbar-actions")!
          .getBoundingClientRect();
        return {
          center: links.x + links.width / 2,
          gap: actions.left - links.right,
        };
      });
      expect(Math.abs(layout.center - width / 2)).toBeLessThan(1);
      expect(layout.gap).toBeGreaterThan(0);
    }
  });

  test("phone scrolling animates the opening scene", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const story = page.locator(".printer-story");
    const outcome = page.locator(".studio-outcome");
    await expect
      .poll(() => story.evaluate((node) => node.hasAttribute("data-motion")))
      .toBe(true);
    const initialTransform = await outcome.evaluate(
      (node) => getComputedStyle(node).transform,
    );
    await page.evaluate(() =>
      scrollTo({ top: innerHeight * 0.65, behavior: "instant" }),
    );
    await expect
      .poll(() =>
        story.evaluate((node) =>
          Number(getComputedStyle(node).getPropertyValue("--exit")),
        ),
      )
      .toBeGreaterThan(0.8);
    await expect
      .poll(() => outcome.evaluate((node) => getComputedStyle(node).transform))
      .not.toBe(initialTransform);
  });

  test("shows the A1 Combo and returns to the X2D on reverse scroll", async ({
    page,
  }) => {
    const assembly = page.getByRole("img", { name: /Full-size Bambu Lab A1/ });
    const story = page.locator(".printer-story");
    const animated = await page.evaluate(
      () =>
        matchMedia(
          "(min-height: 460px) and (prefers-reduced-motion: no-preference)",
        ).matches,
    );
    if (animated) {
      await expect(story).toHaveAttribute("data-motion", "");
      await expect(assembly).not.toBeInViewport();
      await page.evaluate(() =>
        scrollTo({ top: innerHeight, behavior: "instant" }),
      );
      await expect
        .poll(() =>
          story.evaluate((node) =>
            getComputedStyle(node).getPropertyValue("--exit").trim(),
          ),
        )
        .toBe("1");
    } else {
      await assembly.scrollIntoViewIfNeeded();
    }
    await expect(assembly).toBeInViewport();
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await expect(page.locator(".studio-plate")).toBeInViewport();
    if (animated) await expect(assembly).not.toBeInViewport();
  });

  test("menu opens, closes with Escape, and links to services", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const toggle = page.getByRole("button", { name: "Open menu" });
    const menu = page.getByRole("dialog", { name: "Navigation menu" });
    await toggle.click();
    await expect(menu).toBeVisible();
    for (const name of [
      "Materials",
      "Gallery",
      "Blog",
      "3D Shop Cart",
      "Custom print cart",
      "Get a quote",
    ]) {
      await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await toggle.click();
    await menu.getByRole("link", { name: "Services", exact: true }).click();
    await expect(page).toHaveURL(/\/services$/);
    await expect(menu).toBeHidden();
  });

  test("service cards, printing shot and lower homepage remain reachable", async ({
    page,
  }) => {
    const cards = page.locator(".studio-card");
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toHaveAttribute(
      "href",
      "/services#custom-products",
    );
    await expect(cards.nth(1)).toHaveAttribute(
      "href",
      "/services#spare-parts-prototypes",
    );
    await expect(cards.nth(2)).toHaveAttribute("href", "/instant-quote");
    await page.locator(".studio-quality video").scrollIntoViewIfNeeded();
    await expect(page.locator(".studio-quality video")).toBeInViewport();
    await page.locator(".landing-deferred-shell").scrollIntoViewIfNeeded();
    await expect(
      page.getByRole("link", { name: "Chat with Flux 3D on WhatsApp" }),
    ).toBeVisible();
    const sections = page.locator(".studio-sections > .premium-band");
    await expect(sections).toHaveCount(5);
    for (const section of await sections.all()) {
      await section.scrollIntoViewIfNeeded();
    }
    await expect(
      page.getByRole("heading", { name: /what you’ll pay/i }),
    ).toBeAttached();
    await expect(
      page.getByRole("heading", { name: /common\s*questions/i }),
    ).toBeAttached();
  });

  test("the print builds in both directions and the FAQ and footer work", async ({
    page,
  }) => {
    await page.locator(".landing-deferred-shell").scrollIntoViewIfNeeded();
    const process = page.locator(".studio-process");
    await expect(process).toBeVisible();
    const scrollToProgress = (progress: number) =>
      process.evaluate((section, fraction) => {
        const rect = section.getBoundingClientRect();
        scrollTo({
          top: scrollY + rect.top + fraction * (rect.height - innerHeight),
          behavior: "instant",
        });
      }, progress);
    const fill = () =>
      page
        .locator(".studio-meter")
        .evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).a);
    await scrollToProgress(0);
    await expect.poll(fill).toBeLessThan(0.55);
    await scrollToProgress(1);
    await expect.poll(fill).toBeGreaterThan(0.8);
    await scrollToProgress(0);
    await expect.poll(fill).toBeLessThan(0.55);
    const question = page.getByRole("button", {
      name: "How do I request a quote?",
    });
    await question.click();
    await expect(question).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#studio-answer-0")).toBeVisible();
    await question.click();
    await expect(question).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("link", { name: "Back to top", exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeLessThan(5);
    await expect(page.locator(".studio-plate")).toBeInViewport();
  });

  test("reduced motion keeps the printing shot still and allows desktop opt-in", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await expect(page.locator(".studio-card-reveal").first()).toBeAttached();
    const story = page.locator(".printer-story");
    if (await page.evaluate(() => innerWidth >= 800)) {
      await expect(story).toHaveAttribute("data-motion", "");
      const outcome = page.locator(".studio-outcome");
      await page.evaluate(() =>
        scrollTo({ top: innerHeight * 0.4, behavior: "instant" }),
      );
      await expect
        .poll(() =>
          outcome.evaluate((node) => Number(getComputedStyle(node).opacity)),
        )
        .toBeLessThan(0.8);
      await expect(outcome).toHaveCSS("transform", "none");
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.getByRole("button", { name: "Enable full animation" }).click();
      await page.reload();
      await expect(story).toHaveAttribute("data-full-motion", "true");
      await page.evaluate(() =>
        scrollTo({ top: innerHeight * 0.5, behavior: "instant" }),
      );
      await expect
        .poll(() =>
          outcome.evaluate((node) => node.getBoundingClientRect().left),
        )
        .toBeGreaterThan(100);
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.getByRole("button", { name: "Use reduced motion" }).click();
    } else {
      await expect(story).not.toHaveAttribute("data-motion", "");
    }
    const film = page.locator(".studio-quality video");
    await film.scrollIntoViewIfNeeded();
    await expect(film).toHaveAttribute("poster", "/studio/a1-print.webp");
    await expect
      .poll(() => film.evaluate((node) => (node as HTMLVideoElement).paused))
      .toBe(true);
    expect(errors.join("\n")).not.toMatch(
      /hydrat|missing supabase publishable key/i,
    );
  });
});
