#!/usr/bin/env node
/* ============================================================
   Shows the site on this Mac and on phones on the same Wi-Fi, with
   the same clean addresses GitHub Pages gives (/lists/from serves
   lists/from.html).

     node scripts/serve.mjs          then open the address it prints
   ============================================================ */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 8080;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
const isFile = async (p) => (await stat(p).catch(() => null))?.isFile();

createServer(async (req, res) => {
  const wanted = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const base = path.join(ROOT, path.normalize(wanted));
  // Nothing outside the site, and no hidden files (.env, .git).
  if (!base.startsWith(ROOT) || wanted.split("/").some((part) => part.startsWith(".") && part !== ".well-known")) {
    res.writeHead(404).end("Not found");
    return;
  }
  const tries = wanted.endsWith("/") ? [path.join(base, "index.html")] : [base, base + ".html", path.join(base, "index.html")];
  for (const file of tries) {
    if (await isFile(file)) {
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(await readFile(file));
      return;
    }
  }
  res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
}).listen(PORT, "0.0.0.0", () => {
  const wifi = Object.values(networkInterfaces())
    .flat()
    .find((n) => n.family === "IPv4" && !n.internal);
  console.log(`On this Mac:    http://localhost:${PORT}/lists`);
  if (wifi) console.log(`On your phone:  http://${wifi.address}:${PORT}/lists   (same Wi-Fi)`);
  console.log("Stop with Ctrl+C.");
});
