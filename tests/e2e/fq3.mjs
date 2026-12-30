import {browser,T,HELP,S} from "./fqlib.mjs";
const t=T("behaviour"),b=await browser(9421);await b.viewport(390,844,true);const seed=`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`;
await b.boot({lib:"preview",route:"formulas/path/mechanics",seed});await b.waitFor(".fq-node.is-current");await b.eval(HELP);await b.eval(`R.celebrate=()=>{}`);
const open=async i=>{await b.eval(`document.querySelectorAll(".fq-node")[${i}].click()`);await b.waitFor("dialog[open] .fq-ns");await b.sleep(250)};
const cur=()=>b.eval(`document.querySelector(".fq-node.is-current")?.dataset.node`);
// locked
await open(4);let s=await b.eval(`document.querySelector("dialog[open]").innerText`);t.ok(/Finish .* first/.test(s)&&/placement/i.test(s),"locked node explains and offers placement",s);
// failed placement changes nothing
await b.eval(`document.querySelector("dialog[open] [data-place]").click()`);await b.waitFor(".fqs-card");let r=await b.eval(`__fq.run(i=>i%3===0)`);
t.ok(await b.eval(`Object.values(R.state.formulaQuest.nodes).every(n=>!n.placed)`),"failed placement unlocks nothing");await b.shot(S+"h-placefail.png");
t.ok(await b.eval(`!document.querySelector("#view").innerText.includes("undefined")`),"no undefined text");
await b.eval(`R.go("formulas/path/mechanics")`);await b.waitFor(".fq-node.is-current");await open(4);
await b.eval(`document.querySelector("dialog[open] [data-place]").click()`);await b.waitFor(".fqs-card");r=await b.eval(`__fq.run()`);
t.ok(r.every(x=>x.good||x.t||typeof x==="string"),"placement all right",r.filter(x=>!x.good));
t.ok(await b.eval(`Object.values(R.state.formulaQuest.nodes).filter(n=>n.placed).length===4`),"placement opens up to the chosen node",await b.eval(`R.state.formulaQuest.nodes`));
t.ok(await b.eval(`!Object.keys(R.formulas.index().formulas).some(i=>R.formulas.progress(i).state==="mastered")`),"placement grants no mastery");
await b.eval(`R.go("formulas/path/mechanics")`);await b.waitFor(".fq-node.is-current");t.ok(await b.eval(`[...document.querySelectorAll(".fq-node")].indexOf(document.querySelector(".fq-node.is-current"))===4`),"current moves to chosen node",await cur());await b.sleep(700);await b.shot(S+"h-path.png");
// resume after leaving + reload
await open(4);await b.eval(`document.querySelector("dialog[open] [data-go]").click()`);await b.waitFor(".fqs-card");await b.eval(`__fq.answer(true)`);await b.eval(`__fq.next()`);await b.sleep(200);
const at=await b.eval(`[R.state.formulaQuest.active.i,R.state.activity.length]`);await b.eval(`document.querySelector("[data-exit]").click()`);await b.sleep(700);
t.ok(await b.eval(`!document.querySelector(".fqs")&&!document.body.classList.contains("focus-mode")`),"exit leaves session and restores menus");
await b.boot({fresh:false,lib:"preview",route:"formulas",seed:"1"});await b.waitFor(".fq-home");await b.eval(HELP);await b.eval(`R.celebrate=()=>{}`);
t.ok((await b.eval(`R.state.formulaQuest.active.i`))===at[0],"progress kept after reload");await b.eval(`R.go("formulas/session")`);await b.waitFor(".fqs-card");t.ok((await b.eval(`R.state.activity.length`))===at[1],"resuming records nothing twice");r=await b.eval(`__fq.run()`);
// mastery over days: shift stored dates back
const shift=d=>b.eval(`(()=>{const m=${d}*864e5,f=x=>new Date(Date.parse(x)-m).toISOString();R.state.activity.forEach(a=>a.at=f(a.at));Object.values(R.state.cards).forEach(c=>{c.due=f(c.due);c.last=f(c.last)});R.save();return true})()`);
const F="physics.vault.speed",P=()=>b.eval(`(()=>{const p=R.formulas.progress("${F}");return{s:p.state,b:p.base,pct:p.pct,due:p.due,n:p.needs}})()`);
const log=[];const go=async(k,right="()=>true")=>{await b.eval(`R.formulas.start({kind:"${k}",formula:"${F}",formulas:["${F}"],title:"x"})`);await b.waitFor(".fqs-card");const x=await b.eval(`__fq.run(${right})`);await b.sleep(150);const p=await P();log.push([k,p.s,p.pct]);return p};
let p;for(const k of ["learn","recall","apply","focus","focus"])p=await go(k);
t.ok(p.s!=="mastered"&&p.s!=="retained","same-day work can't reach mastery",p);
for(let d=0;d<4&&p.s!=="mastered";d++){await shift(4);for(const k of ["revise","focus"])p=await go(k)}
t.ok(p.s==="mastered","mastery after recall on later days",[p,log]);
const xp0=await b.eval(`R.totalXP()`);
p=await go("focus","()=>false");t.ok(p.s==="revision","two misses lose mastery",p);t.ok(await b.eval(`R.formulas.weak().some(w=>w.id==="${F}")||R.formulas.mistakes().length>0`),"shown as a mistake");
await b.eval(`R.go("formulas/path/mechanics")`);await b.waitFor(".fq-trail");t.ok(await b.eval(`!!document.querySelector(".fq-node.is-revise")`),"node shows Needs revision");
await shift(60);t.ok(await b.eval(`R.formulas.due().includes("${F}")`),"due after time passes");
await b.eval(`R.go("review")`);await b.sleep(600);t.ok(await b.eval(`/Formulas? due/.test(document.querySelector("#view").innerText)`),"review center lists it");
for(let i=0;i<8;i++)p=await go("focus");console.log("recovered",JSON.stringify(p));
// vault + cards
t.ok(await b.eval(`R.formulas.saveVault("${F}")&&!R.formulas.saveVault("${F}")&&R.formulas.saveCard("${F}")&&!R.formulas.saveCard("${F}")&&R.state.savedVault.filter(v=>v.formula==="${F}").length===1`),"vault and flashcard saved once");
t.ok(await b.eval(`(()=>{const k="lib-${F}.card",d=R.state.cards[k].due;R.rateCard(k,"Again");return R.state.cards[k].due!==d&&R.formulas.recall("${F}").id==="weak"})()`),"flashcard rating moves the shared schedule");
await b.eval(`R.go("vault")`);await b.sleep(500);t.ok(await b.eval(`!!document.querySelector('.vault-card a[href*="formulas/formula/"]')`),"vault links to formula");await b.shot(S+"h-vault.png");
console.log(JSON.stringify(log));console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
