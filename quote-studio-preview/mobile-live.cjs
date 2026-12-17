const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto("http://127.0.0.1:8791/");
    await p.waitForTimeout(1300);
    await p.screenshot({ path: "Local-Mobile.png" });
    await p.click("#action");
    await p.waitForSelector("dialog[open]", { timeout: 160000 });
    console.log(await p.textContent("dialog"));
    await p.screenshot({ path: "Local-Result.png" });
    if (!(await p.isVisible("#save"))) throw Error("No results");
  } finally {
    await b.close();
  }
})();
