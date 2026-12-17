const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  for (const webgl of [true, false]) {
    const b = await chromium.launch({
      args: [webgl ? "--enable-unsafe-swiftshader" : "--disable-webgl"],
    });
    try {
      const p = await b.newPage({ viewport: { width: 390, height: 844 } });
      p.setDefaultTimeout(14000);
      const errs = [];
      p.on("pageerror", (e) => errs.push(e.message));
      await p.goto("file://" + process.cwd() + "/Quote-Studio.html");
      assert.equal(await p.isDisabled("#upload"), !webgl);
      const select = async (id) => p.click('[value="' + id + '"]');
      await p.click("#mobile button:nth-child(2)");
      await p.click("#levels button:first-child");
      assert.equal(await p.textContent("#height"), "0.28 mm");
      await select("A2L");
      assert.equal(await p.textContent("#volume"), "330 × 320 × 325 mm");
      assert.equal(await p.textContent("#height"), "0.24 mm");
      await p.click("#mobile button:first-child");
      await select("A1");
      assert.equal(await p.textContent("#volume"), "256 × 256 × 256 mm");
      if (webgl) {
        const T = await import("three");
        const { STLExporter } =
          await import("three/examples/jsm/exporters/STLExporter.js");
        async function upload(x, y, z) {
          const box = new T.Mesh(new T.BoxGeometry(x, y, z));
          box.position.set(54, 87, -34);
          box.updateMatrixWorld();
          const buffer = Buffer.from(new STLExporter().parse(box));
          await p.setInputFiles("#picker", {
            name: "sample.stl",
            mimeType: "model/stl",
            buffer,
          });
          const dims = [x, y, z].map((v) => v.toFixed(1)).join(" × ") + " mm";
          await p.waitForFunction(
            (d) => document.querySelector("#dims").textContent === d,
            dims,
          );
          return dims;
        }
        const dims = await upload(300, 120, 40);
        assert.match(await p.textContent("#fit"), /Too large for A1/);
        assert.equal(await p.textContent("#action"), "Resize model");
        await select("A2L");
        assert.equal(await p.textContent("#dims"), dims);
        assert.match(await p.textContent("#fit"), /Fits A2L/);
        await p.evaluate(() => document.querySelector("canvas").toDataURL());
        await p.waitForTimeout(400);
        await p.screenshot({ path: "Fit-300mm.png" });
        for (const size of [
          [330, 320, 325],
          [331, 320, 325],
          [330, 321, 325],
          [330, 320, 326],
        ]) {
          await upload(...size);
          assert.equal(
            (await p.textContent("#fit")).includes("Fits A2L"),
            size.every((v, i) => v <= [330, 320, 325][i]),
          );
        }
        await select("A1");
        await upload(256, 256, 256);
        assert.match(await p.textContent("#fit"), /Fits A1/);
        await p.click("#resize");
        await p.fill("#scale", "110");
        await p.click("#apply");
        assert.match(await p.textContent("#fit"), /Too large for A1/);
        await select("A2L");
        assert.match(await p.textContent("#fit"), /Fits A2L/);
        await upload(20, 20, 20);
      }
      await p.click("#mobile button:nth-child(2)");
      await p.click("#levels button:nth-child(3)");
      assert.equal(await p.textContent("#action"), "Open local studio");
      assert.equal(await p.textContent("#estimate"), "₹ —");
      await p.click("#mobile button:nth-child(3)");
      assert(await p.isVisible("#advanced"));
      assert.deepEqual(errs, []);
      console.log("PASS", webgl ? "3D" : "Fallback");
    } finally {
      await b.close();
    }
  }
})();
