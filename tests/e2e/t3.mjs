import {browser,T,HELP,S} from "./fqlib.mjs";
const [,,port,w,h,theme]=process.argv,tag=`${w}${theme==="dark"?"d":""}`,t=T("links "+tag),b=await browser(+port);await b.viewport(+w,+h,+w<800);
await b.boot({lib:"preview",route:"formulas",theme,seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9};R.state.theme="${theme}";R.state.profile.onboarding={path:"university",details:{"Department / course":"Nursing","Level":"200 level"},interests:[],goals:[]}`});await b.eval(`document.body.classList.toggle("dark",${theme==="dark"})`);await b.waitFor(".fq-home");await b.eval(HELP);await b.eval(`R.celebrate=()=>{}`);
const sug=()=>b.eval(`JSON.stringify(R.formulas.suggest(3).map(x=>[x.p.id,x.why]))`);
console.log("  nursing",await sug());t.ok(/chem|moles|statistics|probability|gas/.test(await sug()),"nursing student gets relevant paths");
await b.eval(`R.state.profile.onboarding.details={"Department / course":"Civil Engineering","Level":"300 level"}`);console.log("  civil",await sug());t.ok(/statics|strength|fluid/.test(await sug()),"civil engineer gets engineering paths");
await b.eval(`R.state.profile.onboarding.details={}`);console.log("  nothing",await sug());
t.ok(await b.eval(`document.querySelectorAll(".fq-path-card").length>=31`),"every path stays open to everyone");
const rd=()=>b.eval(`JSON.stringify(R.formulas.readiness(Object.keys(R.formulas.index().formulas)))`);console.log("  readiness 0",(await rd()).slice(0,400));
await b.eval(`R.go("readiness?subject=formulas")`);await b.sleep(700);await b.shot(S+`l-${tag}-ready0.png`);
await b.eval(`R.formulas.start({kind:"apply",formula:"physics.vault.ohms-law",formulas:["physics.vault.ohms-law"],title:"x"})`);await b.waitFor(".fqs-card");await b.eval(`__fq.run()`);
await b.eval(`R.formulas.start({kind:"recall",formula:"physics.vault.ohms-law",formulas:["physics.vault.ohms-law"],title:"x"})`);await b.waitFor(".fqs-card");await b.eval(`__fq.run(i=>i!==1)`);
const r1=JSON.parse(await rd());console.log("  readiness 1",JSON.stringify(r1).slice(0,500));const sc=r1.score??r1.overall??r1.pct;t.ok(sc==null||sc<=5,"one good formula doesn't inflate readiness",sc);
await b.eval(`R.go("readiness?subject=formulas")`);await b.sleep(800);t.ok(await b.eval(`/[Cc]overage/.test(document.querySelector("#view").innerText)`),"readiness shows coverage");await b.shot(S+`l-${tag}-ready1.png`);
t.ok(await b.eval(`document.documentElement.scrollWidth<=innerWidth`),"readiness fits");
await b.eval(`R.go("analytics")`);await b.sleep(700);t.ok(await b.eval(`/[Ff]ormula/.test(document.querySelector("#view").innerText)`),"analytics has a formula card");await b.shot(S+`l-${tag}-analytics.png`);
for(const r of ["practice","exam"]){await b.eval(`R.go("${r}")`);await b.sleep(700);console.log("  ",r,await b.eval(`JSON.stringify([location.hash,!!document.querySelector('#view a[href*="formulas/${r}"]'),document.documentElement.scrollWidth-innerWidth])`));}
// Past questions: no current public course has calculations, so this uses a fixture mapping.
await b.eval(`(()=>{const ix=R.formulas.index();ix.pastq={"fixture:ohm":["physics.vault.ohms-law"]};return 1})()`);
const html=await b.eval(`R.formulas.pastqHTML("fixture","ohm")`);t.ok(/Learn this formula/.test(html)&&/do=calc/.test(html)&&/at=symbols/.test(html)&&/at=worked/.test(html),"wrong calculation offers four actions",html.slice(0,300));
t.ok(await b.eval(`R.formulas.pastqHTML("fixture","other")===""`),"unmapped questions show nothing");
await b.eval(`(()=>{R.go("pastq");setTimeout(()=>{document.querySelector("#view").insertAdjacentHTML("afterbegin",R.formulas.pastqHTML("fixture","ohm"))},500)})()`);await b.sleep(900);await b.shot(S+`l-${tag}-pastq.png`);
const from=await b.eval(`location.hash`);await b.eval(`document.querySelector(".fq-fix a[href*='at=worked']").click()`);await b.waitFor(".fq-detail");await b.sleep(400);
t.ok(await b.eval(`/Back to your past questions/.test(document.querySelector("#view").innerText)`),"way back is offered");
await b.eval(`[...document.querySelectorAll("#view a")].find(a=>/Back to your past questions/.test(a.textContent)).click()`);await b.sleep(500);t.ok(await b.eval(`location.hash`)===from,"way back returns to the same place",[from,await b.eval(`location.hash`)]);
await b.eval(`R.go("formulas/formula/physics.vault.ohms-law?from=pastq&do=calc")`);await b.waitFor(".fqs-card");t.ok(await b.eval(`R.state.formulaQuest.active.kind==="calcs"`),"practise this calculation starts a calculation round");
// Public site: nothing visible.
await b.eval(`localStorage.setItem("recalro-library","published")`);
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
