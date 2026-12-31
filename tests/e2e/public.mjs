/* The built public site: E2E_URL=http://127.0.0.1:PORT/ node public.mjs port */
import {browser,T,S} from "./fqlib.mjs";
const t=T("public"),b=await browser(+process.argv[2]);await b.viewport(390,844,true);
await b.boot({lib:"published",route:"dashboard",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`});await b.sleep(900);
t.ok(await b.eval(`R.formulas.load().then(ix=>Object.keys(ix.formulas).length>0&&Object.values(ix.formulas).every(f=>["beta","published"].includes(f.review.state)))`),"formulas are open, and each says whether an academic has reviewed it");
t.ok(await b.eval(`!!document.querySelector('#view a[href*="app/formulas"]')`),"the dashboard links to Formula Quest");
t.ok(await b.eval(`R.NAV.some(g=>g.items.some(i=>i.route==="formulas"))`),"it is in the navigation");
t.ok(await b.eval(`!Object.keys(R.library.index().topics).length`),"draft lessons stay withheld");
for(const r of ["formulas","formulas/book","formulas/exam","formulas/practice","formulas/progress","formulas/formula/physics.vault.speed","formulas/path/mechanics","readiness","practice","exam","analytics","weakness"]){await b.eval(`R.go("${r}")`);await b.sleep(700);const x=await b.eval(`document.querySelector("#view").innerText`);t.ok(x.length>20&&!/couldn't load|isn't available|undefined|preview/i.test(x),r+" opens",x.slice(0,160))}
t.ok(!await b.eval(`!!document.querySelector("[class*=tester],[id*=tester]")`),"no test panel");
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
