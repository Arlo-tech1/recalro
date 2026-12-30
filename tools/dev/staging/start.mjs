/* Local staging for sync tests:  node tools/dev/staging/start.mjs [--port 5178]
   Real: PostgreSQL, PostgREST, this project's migrations and row-level security, the app and supabase-js.
   Emulated: sign-in (a tiny token issuer below), Storage, scheduled jobs. Nothing here talks to a real project.
   Needs Homebrew postgresql and postgrest. Everything lives in a new temporary folder; Ctrl+C stops it. */
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import http from "node:http"; import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../../.."), BIN = process.env.PG_BIN || "/opt/homebrew/bin";
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? Number(process.argv[i + 1]) : d; };
const APP = arg("--port", 5190), GATE = APP + 1, REST = APP + 2, PG = APP + 3, dir = fs.mkdtempSync(path.join(os.tmpdir(), "recalro-staging-")), secret = crypto.randomBytes(40).toString("hex"), kids = [];
const sql = (a) => execFileSync(`${BIN}/psql`, ["-h", "127.0.0.1", "-p", PG, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PGOPTIONS: "-c client_min_messages=error" } }).trim();
const run = (cmd, args, env = {}, log = "log") => { const f = fs.openSync(path.join(dir, `${log}.txt`), "a"), k = spawn(cmd, args, { stdio: ["ignore", f, f], env: { ...process.env, ...env }, cwd: ROOT }); kids.push(k); return k; };
const stop = () => { kids.reverse().forEach((k) => k.kill("SIGINT")); setTimeout(() => process.exit(0), 700); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
const until = async (fn) => { for (let i = 0; i < 80; i++) { try { if (await fn()) return; } catch { /* not ready */ } await new Promise((r) => setTimeout(r, 150)); } throw new Error("Timed out. Logs: " + dir); };

execFileSync(`${BIN}/initdb`, ["-D", `${dir}/db`, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
run(`${BIN}/postgres`, ["-D", `${dir}/db`, "-p", String(PG), "-c", "listen_addresses=127.0.0.1", "-c", "unix_socket_directories="], {}, "postgres");
await until(() => sql(["-c", "select 1"]) === "1");
sql(["-f", path.join(HERE, "shim.sql")]);
const skipped = [];
for (const f of fs.readdirSync(path.join(ROOT, "supabase/migrations")).filter((x) => x.endsWith(".sql")).sort()) {
  try { sql(["-1", "-f", path.join(ROOT, "supabase/migrations", f)]); } catch (e) { skipped.push(`${f}: ${String(e.stderr || e).split("\n").find((l) => /ERROR/.test(l))?.slice(-140)}`); }
}
for (const f of process.argv.filter((a) => a.endsWith(".sql"))) sql(["-1", "-f", path.resolve(f)]);
console.log(`Migrations applied, ${skipped.length} skipped${skipped.map((s) => "\n  - " + s).join("")}`);

fs.writeFileSync(`${dir}/rest.conf`, `db-uri = "postgres://authenticator:local-only@127.0.0.1:${PG}/postgres"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "${secret}"\nserver-host = "127.0.0.1"\nserver-port = ${REST}\n`);
run(`${BIN}/postgrest`, [`${dir}/rest.conf`], {}, "postgrest");

/* ---- Emulated sign-in: the few endpoints supabase-js calls. ---- */
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url"), users = new Map(), refresh = new Map(); let offline = false; const CONFIRM = process.argv.includes("--confirm"); // like the live site: no sign-in until the emailed link is opened
const token = (u) => { const now = Math.floor(Date.now() / 1000), body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: u.id, role: "authenticated", aud: "authenticated", email: u.email, app_metadata: {}, user_metadata: u.user_metadata, iat: now, exp: now + 3600 })}`; return `${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`; };
const view = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: {}, user_metadata: u.user_metadata, created_at: u.created_at, email_confirmed_at: u.unconfirmed ? undefined : u.created_at, identities: [] });
const session = (u) => { const r = crypto.randomUUID(); refresh.set(r, u); return { access_token: token(u), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: r, user: view(u) }; };
http.createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*,authorization,apikey,content-type,prefer,accept-profile,content-profile,x-client-info,x-supabase-api-version", "access-control-allow-methods": "*,PATCH,PUT,DELETE", "access-control-expose-headers": "*" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const json = (c, o) => { res.writeHead(c, { ...cors, "content-type": "application/json" }); res.end(JSON.stringify(o)); }, u = new URL(req.url, "http://x"), parts = []; req.on("data", (d) => parts.push(d)); req.on("end", () => {
    const raw = Buffer.concat(parts);
    if (u.pathname === "/__offline") { offline = u.searchParams.get("on") === "1"; return json(200, { offline }); }
    if (offline) return req.socket.destroy();
    if (u.pathname.startsWith("/rest/v1/")) {
      const h = { ...req.headers, host: `127.0.0.1:${REST}` }; delete h.apikey; if (!/^Bearer ey/.test(h.authorization || "")) delete h.authorization;
      const p = http.request({ host: "127.0.0.1", port: REST, method: req.method, path: req.url.slice(8), headers: h }, (r) => { res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res); }); p.on("error", () => json(502, {})); return p.end(raw);
    }
    const body = raw.length ? JSON.parse(raw) : {}, who = () => { try { const [h, b, s] = (req.headers.authorization || "").slice(7).split("."); if (crypto.createHmac("sha256", secret).update(`${h}.${b}`).digest("base64url") !== s) return null; const id = JSON.parse(Buffer.from(b, "base64url")).sub; return [...users.values()].find((x) => x.id === id); } catch { return null; } };
    if (u.pathname === "/auth/v1/signup") { if (users.has(body.email)) return json(422, { msg: "User already registered" }); const n = { id: crypto.randomUUID(), email: body.email, password: body.password, user_metadata: body.data || {}, created_at: new Date().toISOString() }; users.set(n.email, n); sql(["-c", `insert into auth.users(id,email) values ('${n.id}','${n.email.replace(/'/g, "''")}')`]); if (CONFIRM) { n.unconfirmed = true; return json(200, view(n)); } return json(200, session(n)); }
    if (u.pathname === "/__confirm") { const n = users.get(u.searchParams.get("email")); if (!n) return json(404, {}); delete n.unconfirmed; return json(200, { confirmed: true }); }
    if (u.pathname === "/auth/v1/token") { const n = u.searchParams.get("grant_type") === "password" ? users.get(body.email) : refresh.get(body.refresh_token); if (!n || (body.password !== undefined && n.password !== body.password)) return json(400, { error: "invalid_grant", error_description: "Invalid login credentials" }); if (n.unconfirmed) return json(400, { code: 400, error_code: "email_not_confirmed", msg: "Email not confirmed" }); refresh.delete(body.refresh_token); return json(200, session(n)); }
    if (u.pathname === "/auth/v1/user") { const n = who(); return n ? json(200, view(n)) : json(401, { msg: "invalid token" }); }
    if (u.pathname === "/auth/v1/logout") { res.writeHead(204, cors); return res.end(); }
    json(404, { msg: "not emulated" });
  });
}).listen(GATE, "127.0.0.1");
run(process.execPath, ["server.js"], { PORT: String(APP), RECALRO_LIBRARY_PREVIEW: "1", SUPABASE_URL: `http://127.0.0.1:${GATE}`, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local", GEMINI_API_KEY: "", SUPABASE_SERVICE_ROLE_KEY: "" }, "app");
await until(async () => (await fetch(`http://127.0.0.1:${APP}/api/config`)).ok && (await fetch(`http://127.0.0.1:${REST}/`)).ok);
console.log(`Staging ready: http://127.0.0.1:${APP}/  (API ${GATE}, database ${PG})`);
