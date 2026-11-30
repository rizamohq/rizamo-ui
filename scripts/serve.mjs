// Serves the built registry (public/r) on http://localhost:4400/r/{name}.json, to try items in an app before they are
// published: `npm run build && npm run serve`, then `npx shadcn add http://localhost:4400/r/post-preview.json`.
// Items name each other at https://rizamo.com/r/, so this rewrites those addresses to its own as it serves them.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, normalize } from "node:path";

const port = Number(process.env.PORT ?? 4400);
const root = join(import.meta.dirname, "..", "public");
const local = `http://localhost:${port}/r/`;

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? "/", local).pathname));
  if (!/^\/r\/[a-z0-9-]+\.json$/.test(path)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = (await readFile(join(root, path), "utf8")).replaceAll("https://rizamo.com/r/", local);
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "no-store" }).end(body);
    console.log(`200 ${path}`);
  } catch {
    res.writeHead(404).end();
    console.log(`404 ${path}`);
  }
}).listen(port, "127.0.0.1", () => console.log(`Registry on ${local}{name}.json`));
