import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export function convert(
  bytes,
  python = process.env.FLUX_CONVERSION_PYTHON,
  formats = "obj,3mf,step,iges",
) {
  if (!python?.startsWith("/")) throw Error("Missing conversion environment");
  const script = fileURLToPath(new URL("./convert_model.py", import.meta.url));
  return new Promise((resolve, reject) => {
    const child = spawn(python, ["-B", script, formats], {
      env: {},
      stdio: ["pipe", "pipe", "ignore"],
      timeout: 75000,
    });
    const chunks = [];
    let size = 0;
    child.on("error", reject);
    child.stdin.on("error", () => child.kill());
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > 50 * 1024 ** 2) child.kill();
      else chunks.push(chunk);
    });
    child.on("close", (code) => {
      const model = Buffer.concat(chunks);
      resolve(
        code === 0 &&
          model.length >= 134 &&
          model.length === 84 + model.readUInt32LE(80) * 50
          ? { state: "ready", model }
          : { state: "failed" },
      );
    });
    child.stdin.end(bytes);
  });
}
