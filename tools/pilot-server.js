'use strict';
/* Local-only pilot server for the private EKSU question bank.

   npm run pilot   →  http://127.0.0.1:8100/

   - Binds to 127.0.0.1 only, so nothing is reachable from the network.
   - Serves the normal app through server.js's exported handler (unchanged).
   - Adds GET /__pilot/pastq/<file>.json from private-content/eksu/app-data/,
     which holds ONLY approved, verified questions (see tools/content-pipeline/export_app_data.py).
   - Refuses every request into the private source folders.
   Production never has /__pilot/: private-content/ is gitignored and not deployed,
   and the frontend only asks for it when running on localhost. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const handleRequest = require('../server.js');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'private-content', 'eksu', 'app-data');
const HOLD = path.join(ROOT, 'private-content', 'eksu', 'public-hold');
const PORT = Number(process.env.PILOT_PORT || 8100);
const PRIVATE = /^\/(the-pdf|private-content|Recalro-EKSU-Materials|tools)(\/|$)/i;

http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
  catch { res.writeHead(400); return res.end('Bad request'); }
  if (PRIVATE.test(pathname)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Forbidden'); }
  // Held past-paper PDFs and their catalogue (withdrawn from the public build pending permission).
  if (pathname === '/__pilot/pastq/paper-library.json' || /^\/__pilot\/past-papers\/[a-f0-9]{16,64}\.pdf$/.test(pathname)) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const isPdf = pathname.endsWith('.pdf');
    const file = isPdf ? path.join(HOLD, 'pdfs', path.basename(pathname)) : path.join(HOLD, 'paper-library.json');
    return fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('Not found'); }
      if (!isPdf) {
        const lib = JSON.parse(buf.toString('utf8'));
        lib.notice = 'Private local pilot: these papers are withheld from the public site pending permission.';
        lib.papers = (lib.papers || []).map((p) => ({ ...p, file: `/__pilot/past-papers/${p.id}.pdf` }));
        buf = Buffer.from(JSON.stringify(lib));
      }
      res.writeHead(200, { 'Content-Type': isPdf ? 'application/pdf' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', 'Content-Length': buf.length });
      return res.end(req.method === 'HEAD' ? undefined : buf);
    });
  }
  const m = pathname.match(/^\/__pilot\/pastq\/([a-z0-9-]+\.json)$/);
  if (m) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const file = path.join(DATA, m[1]);
    return fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('Not found'); }
      const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      const body = gz ? zlib.gzipSync(buf) : buf;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), 'Content-Length': body.length });
      return res.end(req.method === 'HEAD' ? undefined : body);
    });
  }
  // Local preview: /?preview opens the workspace without signing in, so the pilot can be
  // tested without Supabase settings. It only exists in this 127.0.0.1 server; the app's
  // authentication code is untouched and deployments are unaffected. Progress is saved in
  // this browser only.
  if ((pathname === '/' || pathname === '/index.html') && new URL(req.url, 'http://127.0.0.1').searchParams.has('preview')) {
    return fs.readFile(path.join(ROOT, 'index.html'), 'utf8', (err, html) => {
      if (err) { res.writeHead(500); return res.end('index.html missing'); }
      const inject = `<div id="pilotPreviewBar" style="position:fixed;z-index:99999;left:50%;top:6px;transform:translateX(-50%);padding:5px 12px;border-radius:99px;background:#1A2B2B;color:#fff;font:600 12px system-ui;opacity:.85;pointer-events:none">Local preview · not signed in · progress saved in this browser only</div>
<script>window.addEventListener('load',()=>setTimeout(()=>{if(typeof openApp==='function'){const r=location.hash.startsWith('#/app/')?location.hash.slice(6):'pastq';openApp(r);}},700));</script>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html.replace('</body>', `${inject}\n</body>`));
    });
  }
  return handleRequest(req, res);
}).listen(PORT, '127.0.0.1', () => console.log(`Recalro private pilot at http://127.0.0.1:${PORT}/  (local only; not for distribution)`));
