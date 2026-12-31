import {browser,T,HELP,S} from "./fqlib.mjs";
const [,,port,w,h,theme]=process.argv,tag=`${w}${theme==="dark"?"d":""}`,t=T("book "+tag),b=await browser(+port);await b.viewport(+w,+h,+w<800);
await b.boot({lib:"preview",route:"formulas",theme,seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9};R.state.theme="${theme}"`});await b.eval(`document.body.classList.toggle("dark",${theme==="dark"})`);await b.waitFor(".fq-home");await b.eval(HELP);await b.sleep(500);
await b.shot(S+`t-${tag}-home.png`);
t.ok(await b.eval(`document.querySelectorAll('.fq-kit a').length===4`),"four tools on the home page");
await b.eval(`R.go("formulas/book")`);await b.waitFor("[data-q]");await b.sleep(600);await b.shot(S+`t-${tag}-book.png`);
const type=async q=>{await b.eval(`(()=>{const i=document.querySelector("#view [data-q]");i.value=${JSON.stringify(q)};i.dispatchEvent(new Event("input",{bubbles:true}))})()`);await b.sleep(330);return b.eval(`JSON.stringify([...document.querySelectorAll("[data-list] .fq-row")].slice(0,4).map(a=>[a.querySelector("b").textContent,a.querySelector("small")?.textContent]))`).then(JSON.parse)};
for(const [q,want,exact] of [["F = ma","Newton's second law",1],["a = F/m","Newton's second law",1],["v = u + at","velocity",1],["ohm","Ohm's law"],["V=IR","Ohm's law",1],["I = V/R","Ohm's law",1],["PV = nRT","Ideal gas law",1],["a^2+b^2=c^2","Pythagoras",1],["mc^2",null],["buffer","Henderson"],["1/2mv^2","Kinetic energy",1],["½mv²","Kinetic energy",1],["pi r^2","Area of a circle",1],["πr²","Area of a circle",1],["melt","Latent heat"],["ln x","",0],["density","Density"],["λf","Wave speed",1],["wave","Wave speed"]]){
 const r=await type(q);if(want===null){console.log("  (",q,JSON.stringify(r.slice(0,2)),")");continue}
 t.ok(r.length&&r.slice(0,3).some(x=>x[0].toLowerCase().includes(want.toLowerCase()))&&(!exact||r.some(x=>x[1]==="Same formula")),`search "${q}" finds ${want||"something"}`,r)}
await type("zzqx");t.ok(await b.eval(`!!document.querySelector("[data-list] a[href*='tutor']")`),"no match offers the AI Tutor");
await type("");await b.eval(`document.querySelector('[data-subj=chemistry]').click()`);await b.sleep(100);
t.ok(await b.eval(`document.querySelectorAll(".fqt-topic").length===6`),"filter by subject shows 6 chemistry topics");
await b.eval(`document.querySelector(".fqt-topic summary").click()`);await b.sleep(300);t.ok(await b.eval(`(()=>{const n=document.querySelectorAll(".fqt-topic[open] .fq-row").length;return n>=5&&document.querySelector(".fqt-topic[open] summary").innerText.includes(String(n))})()`),"topic opens with its formulas");await b.shot(S+`t-${tag}-booktopic.png`);
await b.eval(`document.querySelector(".fqt-topic[open] .fq-row").click()`);await b.waitFor(".fq-detail");await b.sleep(500);await b.shot(S+`t-${tag}-formula.png`);
const x0=await b.eval(`R.state.activity.length`);
t.ok(await b.eval(`["Worked example","Common mistakes","When it applies"].every(h=>new RegExp(h,"i").test(document.querySelector("#view").innerText))||document.querySelector("#view").innerText.slice(0,900)`)===true,"reference page has the worked example, mistakes and conditions",await b.eval(`[...document.querySelectorAll("#view h2")].map(x=>x.textContent)`));
t.ok(await b.eval(`R.formulas.progress("chem.vault.moles").state==="new"`),"reading a formula gives no progress");
await b.eval(`document.querySelector("#view [data-bm],#view [data-bookmark],#view [data-save],#view [aria-label*=ookmark]").click()`);await b.sleep(150);
t.ok(await b.eval(`!!R.state.formulaQuest.bookmarks["chem.vault.moles"]`),"bookmark saved");
await b.eval(`R.go("formulas/book?saved=1")`);await b.sleep(500);t.ok(await b.eval(`document.querySelectorAll("[data-list] .fq-row").length===1`),"bookmark list");
await b.eval(`R.go("formulas/formula/chem.vault.moles")`);await b.waitFor("[data-learn]");await b.eval(`document.querySelector("[data-learn]").click()`);await b.waitFor(".fqs-card");
let r=await b.eval(`__fq.run()`);t.ok(await b.eval(`!!R.state.formulaQuest.nodes["chem.vault.moles/learn"]?.at`),"challenge started from the book completes its node");
await b.eval(`R.go("formulas/practice")`);await b.waitFor("[data-start]");await b.sleep(300);await b.shot(S+`t-${tag}-practice.png`);
t.ok(await b.eval(`document.querySelector('[data-mode=due]').disabled&&document.querySelector('[data-mode=missed]').disabled`),"empty modes are disabled");
await b.eval(`document.querySelector('[data-mode=calc]').click();document.querySelector('[data-subj=engineering]').click();document.querySelector('[data-n="5"]').click();document.querySelector("[data-start]").click()`);await b.waitFor(".fqs-card");
r=await b.eval(`__fq.run(i=>i!==1)`);t.ok(r.length>=5&&r.every(x=>x.kind==="number"||x.kind==="build"),"calculation round is all calculations",r.map(x=>x.type));
await b.sleep(300);await b.shot(S+`t-${tag}-pend.png`);
await b.eval(`R.go("formulas/practice")`);await b.waitFor("[data-start]");await b.sleep(150);t.ok(await b.eval(`!document.querySelector('[data-mode=missed]').disabled`),"missed and weak modes open after a mistake");
await b.eval(`document.querySelector('[data-mode=missed]').click();document.querySelector("[data-start]").click()`);await b.waitFor(".fqs-card");t.ok(await b.eval(`new Set(R.state.formulaQuest.active.steps.map(s=>s.f)).size===1`),"missed mode uses only the missed formula",await b.eval(`JSON.stringify([R.state.formulaQuest.active?.steps.map(s=>s.f),R.formulas.mistakes(),R.state.activity.filter(a=>a.kind==="formula").map(a=>[a.formula.split(".").pop(),a.skill,a.correct,a.retry])])`));
await b.eval(`__fq.run()`);
await b.eval(`R.go("formulas/progress")`);await b.waitFor(".fqt-tiles");await b.sleep(400);await b.shot(S+`t-${tag}-progress.png`);
for(const rt of ["formulas","formulas/book","formulas/practice","formulas/exam","formulas/progress","formulas/formula/chem.vault.moles","formulas/path/electrochemistry"]){await b.eval(`R.go("${rt}")`);await b.sleep(450);const o=await b.eval(`document.documentElement.scrollWidth-innerWidth`);t.ok(o<=0,rt+" fits",o)}
t.ok(!await b.eval(`document.querySelectorAll(".katex-error").length`),"no broken maths");
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
