// Render each <id>.html in a folder to <id>.png (the .doc element only) and <id>.boxes.json
// (bounding boxes of every [data-field] element, in image pixels). Used by build_dataset.py.
// Usage: node render.mjs <folder>
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
import { readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dir = resolve(process.argv[2]);
const SCALE = 1.5;
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: SCALE, viewport: { width: 1600, height: 1400 } });
for (const f of readdirSync(dir).filter((x) => x.endsWith(".html")).sort()) {
  const id = f.replace(/\.html$/, "");
  await page.goto(pathToFileURL(join(dir, f)).href);
  await page.evaluate(() => document.fonts.ready);
  const root = page.locator(".canvas");
  await root.screenshot({ path: join(dir, `${id}.png`) });
  const boxes = await page.evaluate((s) => {
    const r0 = document.querySelector(".canvas").getBoundingClientRect();
    const out = {};
    for (const el of document.querySelectorAll("[data-field]")) {
      const r = el.getBoundingClientRect();
      const k = el.getAttribute("data-field");
      const b = [(r.left - r0.left) * s, (r.top - r0.top) * s, (r.right - r0.left) * s, (r.bottom - r0.top) * s];
      out[k] = out[k] ? [Math.min(out[k][0], b[0]), Math.min(out[k][1], b[1]), Math.max(out[k][2], b[2]), Math.max(out[k][3], b[3])] : b;
    }
    return out;
  }, SCALE);
  writeFileSync(join(dir, `${id}.boxes.json`), JSON.stringify(boxes));
}
await browser.close();
