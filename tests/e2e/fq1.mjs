import {browser,T,HELP,S} from "./fqlib.mjs";
const t=T("accept"),b=await browser(9401);await b.viewport(390,844,true);
await b.boot({lib:"preview",route:"formulas",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`});
t.ok(await b.waitFor(".fq-home"),"home opens");await b.sleep(900);await b.shot(S+"fq-home-new.png");
await b.eval(HELP);
await b.eval(`document.querySelector("[data-fq-first]").click()`);t.ok(await b.waitFor(".fq-node.is-current"),"path opens");await b.sleep(900);await b.shot(S+"fq-path-new.png");
await b.eval(`document.querySelector(".fq-node.is-current").click()`);await b.waitFor("dialog[open] [data-go]");await b.sleep(400);await b.shot(S+"fq-sheet.png");
await b.eval(`document.querySelector("dialog[open] [data-go]").click()`);await b.sleep(1500);if(!await b.eval(`!!document.querySelector(".fqs-card")`))console.log("DBG",await b.eval(`JSON.stringify([location.hash,document.querySelector("#view").innerText.slice(0,200),document.querySelectorAll("dialog").length,!!R.state.formulaQuest.active,!!document.querySelector("dialog[open] [data-go]")])`),b.logs.slice(-5));t.ok(await b.waitFor(".fqs-card",1000),"session opens");await b.sleep(900);await b.shot(S+"fq-discover.png");
for(const n of ["understand","sim","match","memory","build","missing"]){
 if(n!=="build"){await b.eval(`__fq.next()`);await b.sleep(700)}else{await b.eval(`document.querySelector('#view [data-hide]')?.click()`);await b.sleep(400)}
 await b.shot(S+`fq-s-${n}.png`);
 if(["match","build","missing"].includes(n)){const r=await b.eval(`__fq.answer(true)`);t.ok(r.good,`${n} right`,r);await b.sleep(400);await b.shot(S+`fq-s-${n}-fb.png`)}
}
await b.eval(`__fq.next()`);await b.sleep(900);await b.shot(S+"fq-end-learn.png");t.ok(await b.eval(`!!document.querySelector(".fqs-end")`),"results shown");
await b.eval(`document.querySelector("[data-nextnode]").click()`);await b.sleep(700);
let r=await b.eval(`__fq.run()`);t.ok(r.every(x=>x.good),"recall node all right",r.filter(x=>!x.good));await b.sleep(900);await b.shot(S+"fq-end-recall.png");
console.log(await b.eval(`JSON.stringify([R.formulas.progress("physics.vault.speed"),R.totalXP(),Object.keys(R.state.cards),R.state.formulaQuest.nodes])`));
await b.eval(`document.querySelector("[data-nextnode]").click()`);await b.sleep(700);
r=await b.eval(`__fq.run(i=>i!==2)`);t.ok(r.filter(x=>x.bad).length===1,"one deliberate mistake marked",r);t.ok(r.length>(await b.eval("0"))+7,"similar question added",r.length);await b.sleep(900);await b.shot(S+"fq-end-apply.png");
await b.eval(`R.go("formulas/path/mechanics")`);await b.sleep(1200);await b.shot(S+"fq-path-3.png");
await b.eval(`R.go("formulas")`);await b.sleep(1000);await b.shot(S+"fq-home-2.png");
await b.eval(`R.go("formulas/formula/physics.vault.speed")`);await b.sleep(1200);await b.shot(S+"fq-formula.png");
await b.eval(`R.go("formulas/revision")`);await b.sleep(900);await b.shot(S+"fq-revision.png");
console.log(b.exc(), t.end());await b.close?.();process.exit(0);
