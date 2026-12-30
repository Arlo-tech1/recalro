import {browser,T,HELP,S} from "./fqlib.mjs";
const [,,port,w,h,theme]=process.argv,tag=`${w}${theme==="dark"?"d":""}`,t=T("exam "+tag),b=await browser(+port);await b.viewport(+w,+h,+w<800);
await b.boot({lib:"preview",route:"formulas/exam",theme,seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9};R.state.theme="${theme}"`});await b.eval(`document.body.classList.toggle("dark",${theme==="dark"})`);await b.waitFor("[data-start]");await b.eval(HELP);await b.eval(`R.celebrate=()=>{}`);await b.sleep(400);await b.shot(S+`x-${tag}-setup.png`);
await b.eval(`document.querySelector("[data-none]").click()`);t.ok(await b.eval(`document.querySelector("[data-start]").disabled`),"can't start with no topics");
await b.eval(`for(const v of ["mechanics","algebra","gas-laws"])document.querySelector('.fqt-check input[value="'+v+'"]').click();document.querySelector("[data-level=hard]").click();document.querySelector("[data-start]").click()`);await b.waitFor(".fqx [data-input]");await b.sleep(300);
t.ok(await b.eval(`R.state.formulaQuest.exam.steps.length===10`),"ten questions");
const kinds=[];for(let i=0;i<4;i++){kinds.push(await b.eval(`__fq.fillExam(${i!==1})`));await b.sleep(80);if(i===2){await b.eval(`document.querySelector("[data-flag]").click()`);await b.shot(S+`x-${tag}-run.png`)}await b.eval(`document.querySelector("[data-nx]").click()`);await b.sleep(80)}
t.ok(await b.eval(`!document.querySelector(".is-good,.is-bad,.fqs-fb p")`),"no feedback while answering");
await b.eval(`document.querySelector("[data-map]").click()`);await b.sleep(400);await b.shot(S+`x-${tag}-map.png`);t.ok(await b.eval(`document.querySelectorAll(".fqx-map .is-ans").length===4&&document.querySelectorAll(".fqx-map .is-flag").length===1`),"question map shows 4 answered, 1 flagged");
await b.eval(`document.querySelector('[data-goto="0"]').click()`);await b.sleep(400);
t.ok(await b.eval(`!!R.state.formulaQuest.exam.answers[0]&&R.state.formulaQuest.exam.i===0`),"going back keeps the answer");
// Reload in the middle.
await b.eval(`location.hash="#/app/formulas/exam/run"`);const {URL0}=await import("./fqlib.mjs");await b.goto(URL0);for(let i=0;i<60&&!await b.eval("!!(window.RecalroAuth&&window.R&&R.onboarding&&typeof openApp==='function')");i++)await b.sleep(100);
await b.eval(`(()=>{const u={id:"u-1",email:"t@example.test",name:"Alex",raw:{created_at:"2027-01-05T10:00:00Z"}};RecalroAuth.currentUser=()=>u;openApp("formulas/exam")})()`);await b.waitFor("[data-start]");await b.eval(HELP);await b.eval(`R.celebrate=()=>{}`);
t.ok(await b.eval(`/in progress/.test(document.querySelector("#view").innerText)&&/4 of 10 answered/.test(document.querySelector("#view").innerText)`),"after a reload the exam is offered again");
await b.eval(`R.go("formulas/exam/run")`);await b.waitFor(".fqx [data-input]");await b.sleep(200);
for(let i=await b.eval(`R.state.formulaQuest.exam.i`);i<9;i++){if(i>=4)kinds.push(await b.eval(`__fq.fillExam(true)`));await b.sleep(50);await b.eval(`document.querySelector("[data-nx]").click()`);await b.sleep(60)}
const before=await b.eval(`JSON.stringify([R.state.activity.length,R.xp?.total??null])`);
await b.eval(`document.querySelector("[data-submit]").click()`);await b.sleep(400);t.ok(await b.eval(`/1 question is unanswered/.test(document.querySelector("dialog[open]").innerText)`),"warns about the unanswered question");
await b.eval(`[...document.querySelectorAll("dialog[open] button")].find(x=>x.textContent.trim()==="Submit").click()`);await b.waitFor(".fqx-score");await b.sleep(800);await b.shot(S+`x-${tag}-result.png`);
const x=JSON.parse(await b.eval(`JSON.stringify((({score,results,xp,id})=>({score,n:results.length,xp,id,bad:results.map((r,i)=>r.ok?null:[i,r.answered,r.skill]).filter(Boolean)}))(R.state.formulaQuest.exam))`));
t.ok(x.score===8,"score is 8 of 10 (one wrong, one blank)",[x,kinds]);t.ok(x.xp>0,"xp for right answers",x);
t.ok(await b.eval(`R.state.examHistory.filter(h=>h.source==="formulas").length===1&&new Set(R.state.activity.map(a=>a.id)).size===R.state.activity.length`),"one history entry, no repeated records");
await b.eval(`document.querySelectorAll("[data-review] details").forEach(d=>d.open=true)`);await b.sleep(700);t.ok(await b.eval(`document.querySelectorAll("[data-review] details>div:not(:empty)").length===10`),"every question can be reviewed");await b.eval(`document.querySelector("[data-review]").scrollIntoView()`);await b.sleep(200);await b.shot(S+`x-${tag}-review.png`);
t.ok(await b.eval(`document.documentElement.scrollWidth<=innerWidth`),"review fits");
const n0=await b.eval(`R.state.activity.length`);await b.eval(`R.go("formulas/exam/run")`);await b.sleep(500);t.ok(await b.eval(`!document.querySelector(".fqx")`)&&n0===await b.eval(`R.state.activity.length`),"a finished exam can't be submitted twice");
// Time runs out.
await b.eval(`R.go("formulas/exam")`);await b.waitFor("[data-start]");await b.eval(`document.querySelector("[data-start]").click()`);await b.waitFor(".fqx [data-input]");await b.eval(`__fq.m=null`);await b.eval(`__fq.fillExam(true)`);await b.eval(`R.state.formulaQuest.exam.startedAt=new Date(Date.now()-R.state.formulaQuest.exam.seconds*1000-500).toISOString()`);await b.waitFor(".fqx-score",6000);
t.ok(await b.eval(`/time ran out/.test(document.querySelector("#view").innerText)&&R.state.formulaQuest.exam.score===1`),"time running out submits what is answered");
await b.eval(`R.go("dashboard")`);await b.sleep(400);
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
