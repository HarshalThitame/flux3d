const T = require("three");
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const { STLExporter } =
    await import("three/examples/jsm/exporters/STLExporter.js");
  let group = new T.Group();
  for (const [x, y, z, h] of [
    [10, 10, 20, 10],
    [46, 16, 4, 22],
  ]) {
    const part = new T.Mesh(new T.BoxGeometry(x, y, z));
    part.position.z = h;
    group.add(part);
  }
  group.updateMatrixWorld(true);
  const data = new STLExporter().parse(group, { binary: true });
  const fixture = {
    name: "overhang.stl",
    mimeType: "model/stl",
    buffer: Buffer.from(data.buffer),
  };
  const cube = {
    name: "cube.stl",
    mimeType: "model/stl",
    buffer: Buffer.from(
      new STLExporter().parse(new T.Mesh(new T.BoxGeometry(20, 20, 20)), {
        binary: true,
      }).buffer,
    ),
  };
  const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 850 } });
    p.setDefaultTimeout(150000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:8791/");
    await p.waitForSelector("#mat:enabled");
    const rect = await p.locator("canvas").boundingBox();
    await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height * 0.75);
    await p.mouse.down();
    await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height * 0.47, {
      steps: 6,
    });
    await p.mouse.up();
    await p.screenshot({ path: "/tmp/flux-below.png" });
    await p.click("#home");
    await p.setInputFiles("#picker", fixture);
    await p.waitForFunction(
      () => document.querySelector("#filename").textContent === "overhang.stl",
    );
    assert.equal(await p.inputValue("#supports"), "auto");
    await p.click("#action");
    await p.waitForSelector("dialog[open]");
    assert.ok(await p.isVisible("#inspect"), await p.innerText("dialog"));
    await p.click("#inspect");
    assert.equal(await p.textContent("#paths"), "Hide supports");
    await p.click("#paths");
    assert.equal(await p.textContent("#paths"), "Show supports");
    await p.selectOption("#supports", "off");
    await p.waitForSelector("#warning:visible");
    assert.equal(await p.inputValue("#supports"), "off");
    assert.equal(await p.isVisible("#paths"), false);
    const [picker] = await Promise.all([
      p.waitForEvent("filechooser"),
      p.click("#newPlate"),
    ]);
    await picker.setFiles([cube, cube]);
    await p.waitForFunction(
      () => document.querySelectorAll("#objects>div").length === 2,
    );
    await p.click("#all");
    await p.waitForSelector("dialog[open]");
    assert.match(await p.innerText("dialog"), /Plate 2/);
    await p.click("#close");
    assert.equal(await p.isVisible("#warning"), false);
    const initial = await p.textContent("#total");
    await p.evaluate(() => localStorage.setItem("flux-rate-PLA", "0.01"));
    await p.click("#rates");
    await p.waitForSelector("#rates:enabled");
    assert.equal(await p.textContent("#total"), initial);
    assert.equal(await p.locator("#setRate").count(), 0);
    assert.deepEqual(await p.locator("#mat option").allTextContents(), [
      "PLA · ₹3.40/g",
      "PETG · ₹4.00/g",
      "ABS · ₹6.00/g",
      "ASA · ₹7.00/g",
      "TPU · ₹7.50/g",
    ]);
    await p.click("#plates button:first-child");
    assert.equal(await p.isVisible("#warning"), true);
    await p.setViewportSize({ width: 375, height: 812 });
    await p.click("#auto");
    await p.click("#orient");
    assert.match(await p.innerText("dialog"), /Auto orient/);
    await p.click("#turnX");
    assert.match(await p.getAttribute("#orient", "title"), /Manual/);
    await p.click("#mobile button:nth-child(2)");
    await p.click("#reset");
    assert.equal(await p.inputValue("#supports"), "auto");
    await p.selectOption("#mat", "ASA");
    assert.equal(await p.textContent("#machineName"), "Bambu Lab X1 Carbon");
    assert.match(await p.textContent("#rateSummary"), /₹7.00/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS live support paths, detected overhang, no warning on cubes, multi-model, multi-plate, pricing and mobile rotation",
    );
  } finally {
    await b.close();
  }
})();
