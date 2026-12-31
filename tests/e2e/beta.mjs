/* Beta label, disclaimer, error reports and switching formulas off: node beta.mjs port */
import {browser,T,HELP,S} from "./fqlib.mjs";
const t=T("beta"),b=await browser(+process.argv[2]),N="physics.vault.newton2",W="physics.vault.weight";await b.viewport(390,844,true);
await b.send("Page.addScriptToEvaluateOnNewDocument",{source:`(()=>{const f=window.fetch;window.fetch=(u,o)=>{if(String(u).includes("formulas-off.json")){const v=localStorage.getItem("__off");if(v==="fail")return Promise.reject(new Error("offline"));return Promise.resolve(new Response(v||'{"all":false,"off":[]}',{status:200}))}return f(u,o)}})()`});
const seed=`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`,V=x=>b.eval(x),txt=()=>V(`document.querySelector("#view").innerText`),go=async(r,sel)=>{await V(`R.go("${r}");0`);await b.waitFor(sel,15000);await b.sleep(300)};
await b.boot({lib:"published",route:"dashboard",seed});await b.waitFor(".fq-promo",15000);
t.ok(/Beta/.test(await V(`document.querySelector(".fq-promo-k").innerText`)),"banner says Beta");
t.ok(await V(`!!document.querySelector('#sbNav a[href*="formulas"] .fq-tag')`),"navigation says Beta");
await go("formulas",".fq-home");await V(HELP);
t.ok(await V(`document.querySelector(".fq-home h1").innerText.includes("Beta")`),"home title carries the label");
t.ok(/not yet by an academic/.test(await txt()),"home says no academic has checked it");await b.shot(S+"beta-home.png");
await V(`document.querySelector("[data-fq-about]").click()`);await b.sleep(400);t.ok(await V(`/No qualified academic has reviewed/.test(document.querySelector("dialog[open]").innerText)`),"full disclaimer opens");await b.shot(S+"beta-about.png");await V(`document.querySelector("dialog[open] [data-close]").click()`);await b.sleep(400);
for(const [r,sel] of [["formulas/book",".fqt-search"],["formulas/practice","[data-start]"],["formulas/exam","[data-form]"],["formulas/path/mechanics",".fq-unit"]]){await go(r,sel);t.ok(/Checked by AI, not yet reviewed by an academic/.test(await txt()),`${r}: status shown`)}
t.ok(await V(`Object.values(R.formulas.index().formulas).every(f=>f.review.state==="beta")`),"every formula is marked beta, none as reviewed");
// reports
await V(`window.__sent=[];window.__fail=null;R.opsStudent=async(a,d)=>{if(__fail)throw new Error(__fail);__sent.push([a,d]);return{}};0`);
const send=async(what,more)=>{await b.waitFor("dialog[open] .fq-rep");await b.sleep(250);await V(`(()=>{const f=document.querySelector("dialog[open] .fq-rep");f.querySelector('[value=${what}]').click();f.elements.more.value=${JSON.stringify(more)};f.requestSubmit()})()`);await b.sleep(500);return JSON.parse(await V(`JSON.stringify(__sent.at(-1)||null)`))};
await go(`formulas/formula/${N}`,".fq-check");t.ok(/Not yet reviewed by an academic/.test(await txt())&&!/Reviewed by an academic\b/.test((await txt()).replace(/Not yet reviewed/g,"")),"formula page: unreviewed, never reviewed");await b.shot(S+"beta-formula.png");
await V(`document.querySelector("[data-report]").click()`);await b.sleep(400);await b.shot(S+"beta-report.png");let s=await send("units","The unit looks off");
t.ok(s?.[0]==="ticket"&&s[1].category==="bug"&&/Newton's second law/.test(s[1].title)&&s[1].body.includes(N)&&/version 1, beta/.test(s[1].body)&&/unit is wrong/.test(s[1].body)&&/looks off/.test(s[1].body),"formula report carries the id, version, problem and note",s);
t.ok(await V(`!document.querySelector("dialog[open]")`),"report closes after sending");
await V(`__fail="Daily ticket limit reached";document.querySelector("[data-report]").click()`);await send("other","x");t.ok(await V(`/most reports/.test(document.querySelector(".fq-rep-err").innerText)&&/^mailto:info@recalro.com/.test(document.querySelector(".fq-rep-err a").href)`),"daily limit: email offered, text kept");await V(`__fail=null;document.querySelector("dialog[open] [data-close]").click()`);await b.sleep(400);
// every challenge kind
for(const kind of ["learn","sim","recall","apply","mastery","placement","revise","daily","practice","calcs","focus","mixed","review","timed"]){
  const ids=["mixed","mastery","review","placement","timed","daily"].includes(kind)?[N,W]:[N];await V(`R.state.formulaQuest.active=null;R.formulas.start({kind:"${kind}",formulas:${JSON.stringify(ids)},formula:"${N}",path:"mechanics",title:"x"});0`);await b.waitFor(".fqs-card",15000);await b.sleep(250);
  if(kind==="timed"){t.ok(!await V(`!!document.querySelector("#view [data-report]")`),"timed round isn't interrupted by a report button");await V(`R.state.formulaQuest.active.endsAt=Date.now()-1;0`);await b.waitFor(".fqs-end",5000)}
  const before=await V(`JSON.stringify([R.state.formulaQuest.active?.i,R.state.activity.length])`);await V(`document.querySelector("#view [data-report]").click()`);s=await send("answer","");
  t.ok(s&&s[1].body.includes("Formula: physics")&&/Where: /.test(s[1].body)&&s[1].body.length<=2000&&await V(`!!document.querySelector("#view .fqs-card")`)&&before===await V(`JSON.stringify([R.state.formulaQuest.active?.i,R.state.activity.length])`),`${kind}: can be reported without losing the place`,s)}
await V(`R.state.formulaQuest.active=null;R.formulas.start({kind:"recall",formulas:["${N}"],formula:"${N}",path:"mechanics",title:"x"});0`);await b.waitFor(".fqs-card");await b.sleep(200);await V(HELP);await V(`__fq.answer(false)`);await b.sleep(300);await b.shot(S+"beta-challenge.png");
await V(`document.querySelector("#view [data-report]").click()`);s=await send("answer","");t.ok(/step 1/.test(s[1].body),"a report after answering names the step just answered",s);
// exam
await go("formulas/exam","[data-form]");await V(`document.querySelector("[data-none]").click();document.querySelector('.fqt-check input[value=mechanics]').click();document.querySelector("[data-start]").click();0`);await b.waitFor(".fqx .fqs-card",15000);await b.sleep(300);await b.shot(S+"beta-exam.png");
await V(`document.querySelector("#view [data-report]").click()`);s=await send("words","");t.ok(/exam question 1/.test(s[1].body)&&!/answer:/i.test(s[1].body),"exam question can be reported, and the report gives no answer away",s);
// a formula switched off during that exam
const plan=JSON.parse(await V(`JSON.stringify(R.state.formulaQuest.exam.steps.map(s=>s.f))`)),cut=plan[0];
await V(HELP);for(let i=0;i<plan.length;i++){await V(`__fq.fillExam(true)`);await b.sleep(60);if(i<plan.length-1){await V(`document.querySelector("[data-nx]").click()`);await b.sleep(120)}}
const ans=JSON.parse(await V(`JSON.stringify(R.state.formulaQuest.exam.answers)`));
await V(`localStorage.setItem("__off",JSON.stringify({all:false,off:[{id:"${cut}"}]}));const n=Date.now;Date.now=()=>n()+61e3;document.dispatchEvent(new Event("visibilitychange"));0`);await b.sleep(500);
t.ok(await V(`!!document.querySelector(".fqx .fqs-card")&&!!R.formulas.summary("${cut}")`),"an exam in progress isn't disturbed");
await go("formulas",".fq-home");await b.sleep(600);t.ok(await V(`!R.formulas.summary("${cut}")&&R.formulas.isOff("${cut}")`),"after leaving, an open tab picks up the change without a reload");
await go("formulas/exam/run",".fqx .fqs-card");
const x=JSON.parse(await V(`JSON.stringify(R.state.formulaQuest.exam)`)),left=plan.map((f,i)=>i).filter(i=>plan[i]!==cut);
t.ok(x.steps.length===left.length&&left.every((o,n)=>JSON.stringify(x.answers[n]??null)===JSON.stringify(ans[o]??null)),"exam drops only its questions and keeps each other answer with its own question",{cut,plan:plan.length});
await V(`document.querySelector("[data-map]").click()`);await b.sleep(400);await V(`document.querySelector("dialog[open] [data-goto='${left.length-1}']").click()`);await b.sleep(500);await V(`document.querySelector("[data-submit]").click()`);await b.sleep(500);await V(`[...document.querySelectorAll("dialog[open] button")].find(x=>x.innerText.trim()==="Submit").click()`);await b.waitFor(".fqx-score",9000);
t.ok(await V(`R.state.formulaQuest.exam.score===R.state.formulaQuest.exam.steps.length`),"and all of them are still marked right",await V(`R.state.formulaQuest.exam.score`));
await b.waitFor(".fqt-review details");await V(`document.querySelector(".fqt-review details").open=true`);await b.sleep(400);await V(`document.querySelector(".fqt-review [data-report]").click()`);s=await send("answer","");t.ok(/exam results, question 1/.test(s[1].body),"each reviewed exam question can be reported",s);
// everywhere else
await V(`localStorage.setItem("__off",'{"all":false,"off":[]}')`);await b.boot({lib:"published",route:"dashboard",seed});await b.waitFor(".fq-promo",15000);
await go("formulas",".fq-home");await V(`R.formulas.saveVault("${N}");R.formulas.saveCard("${N}");R.state.formulaQuest.nodes["${N}/learn"]={at:new Date().toISOString()};0`);await V(`R.formulas.start({kind:"recall",formulas:["${N}"],formula:"${N}",path:"mechanics",title:"x"});0`);await b.waitFor(".fqs-card");
await V(`localStorage.setItem("__off",'{"all":false,"off":["${N}"]}');R.save({localOnly:true});0`);await b.boot({fresh:false,lib:"published",route:"dashboard",seed});await b.waitFor(".fq-promo",15000);
t.ok(await V(`Object.keys(R.formulas.index().formulas).length===165&&!R.formulas.paths().some(p=>R.formulas.pathFormulas(p).includes("${N}"))`),"switched off: gone from every path");
t.ok(await V(`(async()=>{for(const p of R.formulas.paths()){const m=await R.formulas.bundle(p.id);if(m.has("${N}")||[...m.values()].some(f=>f.related.includes("${N}")))return false}return true})()`),"gone from lessons and related links");
t.ok(await V(`!R.library.search("newton's second law").groups.flatMap(g=>g.items).some(d=>d.quest==="${N}")`),"gone from search");
t.ok(await V(`!R.vaultItems().some(v=>v.formula==="${N}")&&!R.cards().some(c=>c.formula==="${N}")&&R.state.savedVault.some(v=>v.formula==="${N}")&&!!R.state.formulaQuest.nodes["${N}/learn"].at`),"saved copies are hidden, but the student's records are kept");
await V(`R.go("formulas/session")`);await b.waitFor(".fq-home",9000);t.ok(await V(`/being corrected/.test(document.body.innerText)&&!R.state.formulaQuest.active`),"an unfinished challenge on it closes with an explanation");
await go(`formulas/formula/${N}`,".empty");t.ok(/being corrected/.test(await txt()),"its page says it's being corrected");await b.shot(S+"beta-off.png");
await go("formulas/path/mechanics",".fq-unit");t.ok(!/Newton's second law/.test(await V(`document.querySelector(".fq-main").innerText`)),"its path still opens without it");
await V(`localStorage.setItem("__off","fail")`);await b.boot({fresh:false,lib:"published",route:"dashboard",seed});await b.waitFor(".fq-promo",15000);t.ok(await V(`!R.formulas.summary("${N}")`),"if the list can't be fetched, the last known one still applies");
await V(`localStorage.setItem("__off",'{"all":false,"off":[]}')`);await b.boot({fresh:false,lib:"published",route:"dashboard",seed});await b.waitFor(".fq-promo",15000);t.ok(await V(`!!R.formulas.summary("${N}")&&R.vaultItems().some(v=>v.formula==="${N}")&&!!R.state.formulaQuest.nodes["${N}/learn"].at`),"switched back on: everything returns");
await V(`R.state.savedVault.find(v=>v.formula==="${N}").detail="old wrong text";R.save({localOnly:true})`);await b.boot({fresh:false,lib:"published",route:"dashboard",seed});await b.waitFor(".fq-promo",15000);t.ok(await V(`!/old wrong/.test(R.vaultItems().find(v=>v.formula==="${N}").detail)`),"a corrected formula also corrects the student's saved copy");
await V(`localStorage.setItem("__off",'{"all":true,"off":[]}')`);await b.boot({fresh:false,lib:"published",route:"formulas",seed});await b.sleep(1500);t.ok(/closed for corrections/.test(await txt())&&await V(`!R.NAV.some(g=>g.items.some(i=>i.route==="formulas"))`),"the whole feature can be closed",await txt());
console.log("exc",JSON.stringify(b.exc()).slice(0,900),"fails",t.end());await b.close?.();process.exit(0);
