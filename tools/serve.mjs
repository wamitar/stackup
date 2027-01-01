// Local server that sends the same headers as the real host, read from _headers.
//   node tools/serve.mjs [port]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), port = Number(process.argv[2] || 8080);
const types = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", ttf: "font/ttf", woff2: "font/woff2" };
const rules = []; for (const line of fs.readFileSync(path.join(root, "_headers"), "utf8").split("\n")) { if (/^\//.test(line)) rules.push({ re: new RegExp(`^${line.trim().replace(/[.]/g, "\\.").replace(/\*/g, ".*")}$`), h: [] }); else if (/^\s+\S/.test(line)) { const i = line.indexOf(":"); rules.at(-1).h.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); } }
http.createServer((q, s) => {
  let p = decodeURIComponent(new URL(q.url, "http://x").pathname); const file = path.join(root, p.endsWith("/") ? p + "index.html" : p);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { s.writeHead(404); return s.end("Not found"); }
  const h = { "Content-Type": types[file.split(".").pop()] || "application/octet-stream", "Cache-Control": "no-cache" };
  for (const r of rules) if (r.re.test(p)) for (const [k, v] of r.h) h[k] = h[k] && k === "Content-Security-Policy" ? v : v;
  s.writeHead(200, h); fs.createReadStream(file).pipe(s);
}).listen(port, "127.0.0.1", () => console.log(`Open http://127.0.0.1:${port}/`));
