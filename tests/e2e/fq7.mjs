import {browser,T,HELP,S} from "./fqlib.mjs";
const t=T("gate"),b=await browser(9442);await b.viewport(390,844,true);
/* A site with nothing published: the formula count is set to 0 on the way in. */
await b.send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(!/data\\/library\\/index\\.json/.test(String(u)))return r;return new Response(JSON.stringify({...await r.json(),formulas:0}),{status:200})}})()`});
await b.boot({lib:"published",route:"dashboard"});await b.sleep(1500);
t.ok(await b.eval(`!R.formulas.ready()&&!document.querySelector('a[href*="#/app/formulas"]')&&!R.content.achievements.some(a=>/^fq-/.test(a.id))&&!(R.content.extraQuests||[]).length`),"site with no formulas: no entry, badge or quest");
await b.eval(`R.go("formulas")`);await b.sleep(900);const tx=await b.eval(`document.querySelector("#view").innerText`);t.ok(/isn't open yet/.test(tx),"direct link explains",tx);await b.shot(S+"i-gate.png");
await b.eval(`R.go("help")`);await b.sleep(900);t.ok(await b.eval(`!/Formula Quest/.test(document.querySelector("#view").innerText)`),"help doesn't promise it");
t.ok(!b.logs.some(l=>/library-preview/.test(l)),"no draft requested");
await b.boot({lib:"preview",route:"formulas",created:"2027-01-05T10:00:00Z",seed:`R.state.onboarding={v:1,kind:"new",welcome:{at:"x"},tour:{status:"done"}}`});await b.waitFor(".fq-home");await b.sleep(900);
const show=await b.eval(`(()=>{const x=[...document.querySelectorAll("button")].find(e=>/Show me how/.test(e.innerText)&&e.getBoundingClientRect().width);if(!x)return 0;x.click();return 1})()`);t.ok(show,"first visit offers a guide");await b.sleep(900);await b.shot(S+"i-guide.png");
t.ok(await b.eval(`!!document.querySelector("dialog[open],.ob-tip")`),"guide opens");
const sh=await b.eval(`(()=>{const x=[...document.querySelectorAll("dialog[open] button")].find(e=>/Show me/.test(e.innerText));if(x)x.click();return x?.innerText||null})()`);await b.sleep(1300);
t.ok(await b.eval(`!!document.querySelector(".ob-tip")`),"points at the real page",sh);await b.shot(S+"i-tip.png");
await b.boot({lib:"preview",route:"help",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`});await b.sleep(1800);t.ok(await b.eval(`/Formula Quest/.test(document.querySelector("#view").innerText)`),"help lists it when available");
await b.eval(`R.go("learn/search?q=bernoulli")`);await b.sleep(1200);t.ok(await b.eval(`!!document.querySelector('#view a[href*="formulas/formula/"]')||/Bernoulli/.test(document.querySelector("#view").innerText)`),"search finds formulas");await b.shot(S+"i-search.png");
console.log(await b.eval(`JSON.stringify([...document.querySelectorAll('#view a[href*="formulas/"]')].map(a=>a.innerText.slice(0,60)))`));
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
