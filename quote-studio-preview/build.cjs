const fs = require("fs"),
  react = require("react"),
  { renderToStaticMarkup } = require("react-dom/server"),
  icons = require("lucide-react");
async function build() {
  const b = await require("rollup").rollup({
    input: "viewer.js",
    plugins: [
      {
        name: "local-three",
        resolveId(id) {
          if (id === "three")
            return require("path").resolve(
              "../node_modules/three/build/three.module.js",
            );
          if (id.startsWith("three/")) return require.resolve(id);
        },
      },
    ],
  });
  const { output } = await b.generate({ format: "iife" });
  const read = (f) => fs.readFileSync(f, "utf8");
  const page = read("layout.html")
    .replace(/@([A-Z]\w+)/g, (_, name) =>
      renderToStaticMarkup(
        react.createElement(icons[name], { size: 18, strokeWidth: 1.8 }),
      ),
    )
    .replace(
      "STYLES",
      () =>
        read("../src/app/flux-spinner.css") +
        "\n" +
        read("studio.css").replace(
          "FONTDATA",
          fs.readFileSync("space.woff2").toString("base64"),
        ),
    )
    .replace("SCRIPT", () =>
      output[0].code
        .replace(
          "FALLBACK_A1",
          "data:image/webp;base64," +
            fs.readFileSync("fallback-A1.webp").toString("base64"),
        )
        .replace(
          "FALLBACK_A2L",
          "data:image/webp;base64," +
            fs.readFileSync("fallback-A2L.webp").toString("base64"),
        )
        .replaceAll("</script", "<\\/script"),
    );
  fs.writeFileSync("Quote-Studio.html", page);
}
build();
