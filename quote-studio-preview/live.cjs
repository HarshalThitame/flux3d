const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 875 } });
    p.on("pageerror", (e) => console.error(e.message));
    p.on("response", (r) => {
      if (!r.ok()) console.log("HTTP", r.status());
    });
    p.setDefaultTimeout(22000);
    await p.goto("http://127.0.0.1:8791/");
    const T = await import("three"),
      { STLExporter } =
        await import("three/examples/jsm/exporters/STLExporter.js");
    for (const [printer, size] of [
      ["A1", 20],
      ["A2L", 300],
    ]) {
      await p.click('[value="' + printer + '"]');
      const box = new T.Mesh(new T.BoxGeometry(size, 20, 20));
      const buffer = Buffer.from(new STLExporter().parse(box));
      await p.setInputFiles("#picker", {
        name: "test-" + size + ".stl",
        mimeType: "model/stl",
        buffer,
      });
      await p.waitForFunction(
        (n) => document.querySelector("#filename").textContent === n,
        "test-" + size + ".stl",
      );
      assert.equal(await p.textContent("#action"), "Slice model");
      await p.click("#action");
      await p.waitForSelector("dialog[open]");
      console.log(await p.textContent("dialog"));
      assert.match(await p.textContent("dialog"), /100 · 0.20/);
      await p.screenshot({ path: "Live-" + printer + ".png" });
      await p.click("#close");
    }
  } finally {
    await browser.close();
  }
})();
