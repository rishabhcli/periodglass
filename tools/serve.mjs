import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
const port = Number(process.env.PORT || 4146);
const base = path.resolve("web");
http
  .createServer(async (req, res) => {
    try {
      const p = new URL(req.url, "http://localhost").pathname;
      const file = path.resolve(base, "." + (p === "/" ? "/index.html" : p));
      if (!file.startsWith(base + path.sep)) throw Error();
      const data = await fs.readFile(file);
      res.writeHead(200, {
        "Content-Type":
          {
            ".mjs": "text/javascript",
            ".json": "application/json",
            ".html": "text/html",
            ".css": "text/css",
            ".svg": "image/svg+xml",
          }[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  })
  .listen(port, "127.0.0.1", () =>
    console.log("Periodglass on http://127.0.0.1:" + port),
  );
