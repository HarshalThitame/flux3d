// Run from the repository root. All endpoints are intercepted, including checkout.
const req = require,
  { chromium } = req("playwright"),
  fs = require("fs"),
  T = req("three"),
  { STLExporter } = req("three/examples/jsm/exporters/STLExporter.js"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
    });
    page.setDefaultTimeout(14000);
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    let original,
      sourceDigest,
      progressSent = false;
    let slices = 0,
      price = 0;
    await page.route("**/*", async (route) => {
      const r = route.request(),
        u = new URL(r.url());
      if (u.pathname === "/original") {
        original = r.postDataBuffer();
        await new Promise((resolve) => setTimeout(resolve, 500));
        return route.fulfill({ status: 200, body: "" });
      }
      if (u.pathname === "/cart/delivery" || u.pathname === "/cart")
        return route.fulfill({ contentType: "text/html", body: "Checkout" });
      if (u.pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: fs
            .readFileSync("quote-studio-preview/Quote-Studio.html", "utf8")
            .replace("<body>", '<body data-pricing="v2" data-relay="true">'),
        });
      if (u.pathname === "/api/materials")
        return route.fulfill({
          json: {
            materials: [
              {
                name: "PLA",
                id: "pla",
                pricePerGram: 3.4,
                colors: [{ name: "Orange" }],
              },
            ],
          },
        });
      if (u.pathname === "/api/quote/studio/pricing") {
        const b = r.postDataJSON();
        price++;
        assert.equal(b.finish, "none");
        if (b.commit) {
          assert.equal(b.commit, String(b.quantity).repeat(64));
          if (!b.prepareUploads) assert.equal(b.quantity, 2);
          const file = b.originals[0][0];
          assert.equal(file.name, "test.stl");
          assert.equal(
            require("node:crypto")
              .createHash("sha256")
              .update(JSON.stringify([[file.name, file.size, file.digest]]))
              .digest("hex"),
            sourceDigest,
          );
          if (b.prepareUploads)
            return route.fulfill({
              json: { uploads: [["http://localhost:3331/original"]] },
            });
          return route.fulfill({ json: { saved: true, ids: ["plate1"] } });
        }
        return route.fulfill({
          json: {
            subtotal: 57780 * b.quantity,
            total: 57780 * b.quantity,
            finishing: 0,
            hours: 24,
            delivery: 0,
            key: String(b.quantity).repeat(64),
          },
        });
      }
      if (r.method() === "POST") {
        assert.equal(u.searchParams.get("pricing"), "v2");
        sourceDigest = u.searchParams.get("sourceDigest");
        slices++;
        return route.fulfill({ json: { id: "abc" } });
      }
      if (u.searchParams.has("id") && !progressSent) {
        progressSent = true;
        return route.fulfill({
          json: { state: "slicing", stages: ["layers", "walls", "supports"] },
        });
      }
      return route.fulfill({
        json: u.searchParams.has("id")
          ? {
              state: "ready",
              result: {
                printer: "A1",
                grams: 100,
                seconds: 18000,
                layer: 0.2,
                material: "PLA",
                layers: 100,
                dimensions: [20, 20, 20],
              },
            }
          : { online: true, signedIn: true },
      });
    });
    await page.goto("http://localhost:3331/");
    await page.waitForSelector("#mat:not([disabled])");
    const buffer = Buffer.from(
      new STLExporter().parse(new T.Mesh(new T.BoxGeometry(20, 20, 20))),
    );
    await page.setInputFiles("#picker", {
      name: "test.stl",
      mimeType: "model/stl",
      buffer,
    });
    await page.waitForFunction(
      () => document.querySelector("#filename").textContent === "test.stl",
    );
    await page.click("#action");
    await page.click("#sendPlate");
    await page.waitForFunction(
      () =>
        document.querySelector("#price").textContent === "Generating supports",
    );
    await page.waitForSelector("#buyProject:enabled", { state: "attached" });
    if (await page.locator("dialog[open]").count()) await page.click("#close");
    assert.equal(await page.inputValue("#repeats"), "1");
    await page.fill("#repeats", "2");
    await page.waitForFunction(() =>
      document.querySelector("#total").textContent.includes("1,155.60"),
    );
    assert.equal(
      await page.locator('#finishing, a[href*="classic=1"]').count(),
      0,
    );
    assert.equal(await page.locator("#checkoutActions #repeats").count(), 1);
    await page.waitForSelector("#buyProject:enabled");
    await page.click("#projectOrder summary");
    assert.equal(await page.locator("#buyProject").isVisible(), true);
    for (const width of [1024, 320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(350);
      const qty = await page.locator("#repeats").boundingBox();
      const add = await page.locator("#addProject").boundingBox();
      const buy = await page.locator("#buyProject").boundingBox();
      assert.ok(
        qty.x >= 0 &&
          qty.x + qty.width <= add.x &&
          add.x + add.width <= buy.x &&
          buy.x + buy.width <= width,
        "Checkout controls at " + width,
      );
      assert.equal(
        await page.evaluate(() => document.body.scrollWidth > innerWidth),
        false,
      );
    }
    const cart = process.argv.includes("--cart");
    await page.click(cart ? "#addProject" : "#buyProject");
    await page.waitForSelector("#savingProject:visible");
    await page.waitForURL(cart ? "**/cart" : "**/cart/delivery?project=plate1");
    assert.deepEqual(original, buffer);
    assert.ok(price >= 4);
    console.log({
      errors,
      slices,
      price,
      overflow: await page.evaluate(
        () => document.body.scrollWidth > innerWidth,
      ),
    });
    assert.equal(slices, 1);
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
