// [[demo statik sunucu — 8099, sıfır bağımlılık]]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = 8099;

http.createServer((req, res) => {
  // BOT DUVARI TAKLİDİ: /botwall yolu, tarayıcı gezinmesi olmayan istekleri
  // (service worker fetch → Sec-Fetch-Mode: cors) 403 ile reddeder.
  // Gerçek bir sekmeyle gelen istek (navigate) sayfayı normal alır.
  if (req.url.startsWith("/botwall") && req.headers["sec-fetch-mode"] !== "navigate") {
    res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" });
    return res.end("<h1>403 bot korumasi</h1>");
  }
  const file = req.url.startsWith("/changing") ? "changing.html" : "product.html";
  const html = fs.readFileSync(path.join(DIR, file), "utf8");
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}).listen(PORT, () => console.log(`demo sayfası: http://localhost:${PORT}`));
