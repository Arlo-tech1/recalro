/* The built public site: E2E_URL=http://127.0.0.1:PORT/ node public.mjs port */
import {browser,T,S} from "./fqlib.mjs";
const t=T("public"),b=await browser(+process.argv[2]);await b.viewport(390,844,true);
await b.boot({lib:"published",route:"dashboard",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`});await b.sleep(900);
t.ok(await b.eval(`!R.formulas.index()||!Object.keys(R.formulas.index().formulas).length`),"no formulas are loaded");
t.ok(await b.eval(`!document.querySelector('a[href*="app/formulas"]')`),"no links to Formula Quest on the dashboard");
t.ok(await b.eval(`!R.NAV.some(g=>g.items.some(i=>i.route==="formulas"))`),"not in the navigation");
for(const r of ["formulas","formulas/book","formulas/exam","formulas/practice","formulas/progress","formulas/formula/physics.vault.speed","formulas/path/mechanics","readiness","practice","exam","analytics","weakness"]){await b.eval(`R.go("${r}")`);await b.sleep(450);const x=await b.eval(`document.querySelector("#view").innerText`);t.ok(x.length>20&&!/Ohm's law|Mechanics path|Formula Book|formula exam/i.test(x),r+" shows nothing unreviewed",x.slice(0,160))}
t.ok(!await b.eval(`!!document.querySelector("[class*=tester],[id*=tester]")`),"no test panel");
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
