// With the local workbench running, pass the synthetic STL from production-check.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const file = process.argv[2];
assert(file, "Pass a generated 50 MB STL");
assert(require("node:fs").statSync(file).size >= 50000000);
(async () => {
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:8791/", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#mat:enabled", {
      state: "attached",
      timeout: 15000,
    });
    await page.evaluate(() => {
      window.blocks = [];
      new PerformanceObserver((l) =>
        window.blocks.push(...l.getEntries().map((e) => e.duration)),
      ).observe({ type: "longtask" });
    });
    const start = Date.now();
    await page.locator("#picker").setInputFiles(file);
    await page.waitForFunction(
      (name) => document.querySelector("#filename").textContent === name,
      path.basename(file),
      { timeout: 60000 },
    );
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );
    const metrics = await page.evaluate(() => ({
      blocks: window.blocks,
      width: document.querySelector("canvas").width,
      overflow: document.body.scrollWidth > innerWidth,
      dimensions: document.querySelector("#dims").textContent,
    }));
    console.log({ ms: Date.now() - start, ...metrics });
    assert.deepEqual(errors, []);
    assert.equal(metrics.overflow, false);
    assert.equal(metrics.width, 390);
    assert.match(metrics.dimensions, /20.0 × 20.0 × 20.0 mm/);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
