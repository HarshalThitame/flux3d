const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 875 } });
    p.setDefaultTimeout(145000);
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    await p.goto("http://127.0.0.1:8791/");
    if (process.argv[2]) {
      const file = process.argv[2];
      await p.click('[value="X2D"]');
      await p.selectOption("#mat", "ABS");
      await p.setInputFiles("#picker", file);
      await p.waitForFunction(
        (n) => document.querySelector("#filename").textContent === n,
        path.basename(file),
      );
      for (const [printer, mode, weight, layers] of [
        ["X2D", "off", 35.77, 88],
        ["A1", "normal", 45.7, 119],
        ["A1", "off", 44.44, 88],
      ]) {
        await p.click('[value="' + printer + '"]');
        await p.selectOption("#supports", mode);
        assert.equal(await p.textContent("#action"), "Slice model");
        await p.click("#action");
        await p.waitForSelector("dialog[open]");
        console.log(await p.innerText("dialog"));
        const r = await p.evaluate(
          async () =>
            (
              await (
                await fetch(
                  "/slice/" + sessionStorage.getItem("flux-local-job"),
                )
              ).json()
            ).result,
        );
        assert.equal(r.grams, weight);
        assert.equal(r.layers, layers);
        assert.equal(r.split.support > 0, mode !== "off");
        await p.click("#close");
      }
    }
    const T = await import("three"),
      { STLExporter } =
        await import("three/examples/jsm/exporters/STLExporter.js");
    const buffer = Buffer.from(
      new STLExporter().parse(new T.Mesh(new T.BoxGeometry(20, 10, 40)), {
        binary: true,
      }).buffer,
    );
    await p.setInputFiles("#picker", {
      name: "tall.stl",
      mimeType: "model/stl",
      buffer,
    });
    await p.waitForFunction(
      () => document.querySelector("#filename").textContent === "tall.stl",
    );
    // Inspect the actual Z-up binary sent to the worker without queuing test jobs.
    await p.route("**/slice?*", (route) => route.fulfill({ status: 422 }));
    async function inspectUpload(height) {
      const request = p.waitForRequest(
        (r) => r.method() === "POST" && r.url().includes("/slice?"),
      );
      await p.click("#action");
      const bytes = (await request).postDataBuffer();
      const z = [];
      for (let i = 84; i < bytes.length; i += 50) {
        for (const offset of [20, 32, 44])
          z.push(bytes.readFloatLE(i + offset));
      }
      assert.ok(Math.abs(Math.min(...z)) < 0.001);
      assert.ok(Math.abs(Math.max(...z) - height) < 0.001);
      await p.click("#close");
      return z;
    }
    const original = await inspectUpload(40);
    await p.click("#orient");
    await p.click("#autoOrient");
    const auto = await inspectUpload(10);
    await p.click("#top");
    await p.click("#orient");
    await p.click("#layFace");
    await p.locator("canvas").first().click();
    await p.waitForSelector("#pickHint", { state: "hidden" });
    assert.match(await p.getAttribute("#orient", "title"), /Lay on face/);
    const flipped = await inspectUpload(10);
    assert.ok(flipped.every((z, i) => Math.abs(z + auto[i] - 10) < 0.001));
    await p.click("#orient");
    await p.click("#original");
    assert.deepEqual(await inspectUpload(40), original);
    console.log("PASS original, auto orient, lay on face and restore");
    assert.match(await p.getAttribute("#orient", "title"), /Original/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
