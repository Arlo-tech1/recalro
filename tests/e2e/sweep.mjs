/* Every Formula Quest page at one width and theme: overflow, contrast, tap size, broken maths. */
import {browser,T,HELP,S,audit} from "./fqlib.mjs";
const [,,port,w,theme]=process.argv,t=T(`sweep ${w} ${theme}`),b=await browser(+port);await b.viewport(+w,800,+w<800);
await b.boot({lib:"preview",route:"formulas",theme,seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9};R.state.theme="${theme}"`});await b.eval(`document.body.classList.toggle("dark",${theme==="dark"})`);await b.waitFor(".fq-home");await b.eval(HELP);await b.eval(`R.celebrate=()=>{};R.toast=()=>{}`);
await b.eval(`R.formulas.start({kind:"practice",formulas:["physics.vault.ohms-law","chem.vault.moles","maths.vault.gradient"],limit:6,title:"x"})`);await b.waitFor(".fqs-card");await b.eval(`__fq.run(i=>i%3!==1)`);
const AUDIT=audit(theme);
// The audit must notice a faulty page before its "all clear" means anything.
await b.eval(`document.querySelector("#view").insertAdjacentHTML("beforeend",'<div id="plant" style="width:3000px;background:#fff"><p style="color:#bbb;background:#fff">Planted faint text</p><button style="width:12px;height:12px;padding:0;min-height:0;min-width:0"></button></div>')`);
await b.sleep(900);const planted=JSON.parse(await b.eval(AUDIT));await b.eval(`document.querySelector("#plant").remove()`);t.ok(planted.low.some(x=>/Planted/.test(x))&&planted.small.length,"the audit notices planted faults",planted);
const paths=JSON.parse(await b.eval(`JSON.stringify(R.formulas.paths().map(p=>p.id))`));
for(const rt of ["formulas","formulas/book","formulas/book?q=energy","formulas/practice","formulas/exam","formulas/progress","formulas/revision","formulas/formula/chem.vault.gibbs-equilibrium","formulas/formula/eng.vault.darcy-weisbach","formulas/formula/maths.vault.quadratic-formula","formulas/formula/chem.vault.cell-potential","readiness?subject=formulas",...paths.filter((_,i)=>i%4===(+w%4)).map(p=>"formulas/path/"+p)]){await b.eval(`R.go("${rt}")`);await b.sleep(420);await b.eval(`document.querySelectorAll("#view details").forEach(d=>d.open=true)`);await b.sleep(180);const r=JSON.parse(await b.eval(AUDIT));t.ok(r.over<=0&&!r.low.length&&!r.small.length&&!r.kx&&!r.nan,rt,r)}
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
