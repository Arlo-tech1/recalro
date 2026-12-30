/* Contact sheet of screenshots: node contact.mjs out.png width a.png b.png … */
import { launch } from "./cdp.mjs"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const [, , out, w, ...files] = process.argv, D = process.env.SHOTS || path.join(os.tmpdir(), "recalro-e2e/shots"), html = path.join(os.tmpdir(), `contact-${process.pid}.html`);
fs.writeFileSync(html, `<body style="margin:0;display:flex;gap:10px;align-items:flex-start;background:#888;width:max-content">${files.map((f) => `<img style="width:${w}px" src="file://${D}/${f}">`).join("")}`);
const b = await launch({ port: 9300 + (process.pid % 90), profile: path.join(os.tmpdir(), `recalro-e2e/c${process.pid}`) });
await b.send("Page.enable"); await b.send("Page.navigate", { url: `file://${html}` }); await new Promise((r) => setTimeout(r, 900));
const s = JSON.parse(await b.eval("JSON.stringify([document.body.scrollWidth,Math.min(1500,document.body.scrollHeight)])"));
await b.viewport(s[0], s[1], false); await b.shot(out); await b.close?.(); process.exit(0);
