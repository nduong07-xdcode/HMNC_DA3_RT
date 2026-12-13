import { cp, mkdir, writeFile } from "node:fs/promises";

const api = new URL(process.env.FORECAST_API_URL || "http://127.0.0.1:8100");
if (!["http:", "https:"].includes(api.protocol))
  throw new Error("Invalid FORECAST_API_URL");
await mkdir("dist", { recursive: true });
for (const file of [
  "index.html",
  "app.js",
  "chart.js",
  "styles.css",
  "assets",
]) {
  await cp(file, "dist/" + file, { recursive: true, force: true });
}
await writeFile(
  "dist/config.js",
  "window.FORECAST_API_URL = " + JSON.stringify(api.origin) + ";\n",
);
