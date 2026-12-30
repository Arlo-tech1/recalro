/* Local testing of Formula Quest:  npm run test:formulas   (then open the address it prints)

   Runs the normal server with draft formulas on, plus a local test account and a small test panel.
   It listens on this computer only and removes every cloud and AI key from its own process, so
   nothing done here can reach a real account. Nothing in tools/ is ever part of the public site. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(DIR, "../.."), PORT = Number(process.env.PORT || 5180);
for (const k of Object.keys(process.env)) if (/SUPABASE|OPENAI|GEMINI|API_KEY|TOKEN|SECRET/i.test(k)) delete process.env[k];
process.env.RECALRO_LIBRARY_PREVIEW = "1"; process.env.NODE_ENV = "development";
process.chdir(ROOT);
execFileSync(process.execPath, ["tools/library/build.mjs", "--drafts", "--keep"], { stdio: "inherit" });
const handle = createRequire(import.meta.url)("../../server.js");
const send = (res, type, body) => { res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }); res.end(body); };
http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/" || pathname === "/index.html") return send(res, "text/html", fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace("</body>", '<script src="/__tester.js"></script></body>'));
  if (pathname === "/__tester.js") return send(res, "text/javascript", fs.readFileSync(path.join(DIR, "tester-panel.js"), "utf8"));
  if (pathname === "/phone") return send(res, "text/html", fs.readFileSync(path.join(DIR, "tester-phone.html"), "utf8"));
  return handle(req, res);
}).listen(PORT, "127.0.0.1", () => console.log(`\nFormula Quest test site\n  Desktop:  http://localhost:${PORT}/#/app/formulas\n  Phone:    http://localhost:${PORT}/phone\n`));
