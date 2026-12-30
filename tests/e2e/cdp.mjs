// Minimal Chrome DevTools Protocol driver (Node 22, global WebSocket).
import { spawn } from "node:child_process";
import fs from "node:fs";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export async function launch({ port = 9333, profile }) {
  const proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "about:blank"], { stdio: "ignore" });
  process.on("exit", () => proc.kill());
  for (const sig of ["SIGINT", "SIGTERM", "SIGALRM"]) process.once(sig, () => process.exit(1));
  if (await fetch(`http://127.0.0.1:${port}/json`).then(() => true, () => false)) throw new Error(`Port ${port} is already used by another browser`);
  let tabs;
  for (let i = 0; i < 200; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.length) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const page = tabs.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const logs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } else if (d.method === "Runtime.exceptionThrown") logs.push("EXC " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)); else if (d.method === "Runtime.consoleAPICalled" && (d.params.type === "error" || d.params.type === "warning")) logs.push(d.params.type.toUpperCase() + " " + d.params.args.map((a) => a.value ?? a.description).join(" ")); else if (d.method === "Network.responseReceived" && d.params.response.status >= 400) logs.push(`HTTP ${d.params.response.status} ${d.params.response.url}`); };
  const send = (method, params = {}, ms = 45000) => new Promise((res, rej) => { const i = ++id, timer = setTimeout(() => { pending.delete(i); rej(new Error(`${method} timed out`)); }, ms); pending.set(i, (d) => { clearTimeout(timer); res(d); }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Runtime.enable"); await send("Page.enable"); await send("Network.enable");
  const api = {
    send, logs, proc,
    async eval(expr, ms) { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, ms); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result?.result?.value; },
    async goto(url) { await send("Page.navigate", { url }); await api.sleep(400); for (let i = 0; i < 100; i++) { try { if (await api.eval(`document.readyState==="complete" && !!(window.R && window.R.openApp && window.R.learn)`)) break; } catch {} await api.sleep(150); } await api.sleep(300); },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    async waitFor(sel, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (await api.eval(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await api.sleep(100); } throw new Error("Timeout waiting for " + sel); },
    async click(sel) { const ok = await api.eval(`(()=>{const e=document.querySelector("#view "+${JSON.stringify(sel)})||document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.scrollIntoView({block:"center"}); e.click(); return true;})()`); if (!ok) throw new Error("No element " + sel); await api.sleep(250); },
    async viewport(width, height, mobile) { await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile }); await send("Emulation.setTouchEmulationEnabled", { enabled: !!mobile, maxTouchPoints: mobile ? 1 : 0 }); },
    async shot(path) { const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); fs.writeFileSync(path, Buffer.from(r.result.data, "base64")); },
    async overflow() { return api.eval(`(()=>{const w=document.documentElement.clientWidth; const bad=[...document.querySelectorAll('#view *')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0 && r.right>w+1 && !e.closest('.lx-stages,.md-table,.md-math,.katex-display,.lx-md table')}).slice(0,5).map(e=>e.tagName+'.'+[...e.classList].join('.')+' '+Math.round(e.getBoundingClientRect().right)); return {w, scrollW: document.documentElement.scrollWidth, bad};})()`); },
    close() { try { ws.close(); } catch {} proc.kill(); },
  };
  return api;
}
