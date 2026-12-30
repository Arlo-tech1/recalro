/* Real-account sync against local staging:  node tools/dev/staging/start.mjs   then   node tests/e2e/staging.mjs */
process.env.E2E_URL ||= "http://127.0.0.1:5190/";
const {browser,T,HELP,URL0}=await import("./fqlib.mjs");
const API=`http://127.0.0.1:${+new URL(URL0).port+1}`,t=T("staging"),run=Date.now(),mail=n=>`student${n}-${run}@example.test`,PW="Test-pass-9182!";
const [A,B]=await Promise.all([browser(+(process.argv[2]||9541)),browser(+(process.argv[2]||9541)+1)]);await A.viewport(390,844,true);await B.viewport(1100,800,false);
const ready=async b=>{for(let i=0;i<100&&!await b.eval("!!(window.RecalroAuth&&window.RecalroSupabase?.client&&window.R&&R.onboarding&&document.readyState==='complete')",900).catch(()=>false);i++)await b.sleep(100);await b.sleep(400)};
const open=async b=>{await b.goto(URL0);await b.eval(`localStorage.setItem("recalro-library","preview")`);await b.goto(URL0);await ready(b)};
const login=async(b,n)=>{await b.eval(`(async()=>{await RecalroAuth.signIn("${mail(n)}","${PW}");await RecalroAuth.ensureProfile();await RecalroCloudSync.activate(RecalroAuth.currentUser().id);R.state.onboarding={v:1,kind:"existing",whatsNew:9};openApp("formulas")})()`).catch(e=>{console.log("LOGIN",n,e.message,JSON.stringify(b.logs.slice(-6)));throw e});await b.waitFor(".fq-home");await b.eval(HELP);await b.eval(`R.celebrate=()=>{};R.toast=()=>{}`)};
const reload=async b=>{await b.eval(`window.__old=1`);await b.send("Page.reload",{});for(let i=0;i<100&&await b.eval("!!window.__old",900).catch(()=>true);i++)await b.sleep(80);await ready(b);await b.sleep(500);await b.eval(`openApp("formulas")`);await b.waitFor(".fq-home",12000);await b.eval(HELP);await b.eval(`R.celebrate=()=>{};R.toast=()=>{}`)};
const flush=b=>b.eval(`RecalroCloudSync.flush().then(()=>"ok",e=>e.message)`);
const st=async b=>JSON.parse(await b.eval(`(()=>{const s=R.state,q=s.formulaQuest,ids=s.activity.map(a=>a.id);return JSON.stringify({xp:s.activity.reduce((n,a)=>n+(a.xp||0),0),level:R.levelInfo(),n:ids.length,dupes:ids.length-new Set(ids).size,nodes:Object.keys(q.nodes).filter(k=>q.nodes[k].at).sort(),marks:Object.keys(q.bookmarks).sort(),cards:Object.keys(s.cards).filter(k=>/vault/.test(k)).sort(),ach:JSON.stringify(s.achievements||s.unlocked||{}),streak:R.formulas.streak().current,active:q.active&&[q.active.id,q.active.i],exam:q.exam&&[q.exam.id,Object.keys(q.exam.answers).length]})})()`));
const play=async(b,f,kind="learn",right="()=>true")=>{await b.eval(`R.formulas.start({kind:"${kind}",node:"${f}/${kind}",formula:"${f}",formulas:["${f}"],title:"x"});0`);await b.sleep(250);await b.eval(`[...document.querySelectorAll("dialog[open] button")].find(x=>/Start the new/.test(x.textContent))?.click()`);await b.sleep(350);await b.waitFor(".fqs-card");await b.eval(`__fq.run(${right})`);await b.sleep(150)};
const cloud=async b=>JSON.parse(await b.eval(`(async()=>{const c=RecalroSupabase.client,{data}=await c.from("user_app_state").select("user_id,state");return JSON.stringify({rows:data.length,act:data[0]?.state.activity?.length||0,xp:(data[0]?.state.activity||[]).reduce((n,a)=>n+(a.xp||0),0)})})()`));

await Promise.all([open(A),open(B)]);
await Promise.all([A,B].map(b=>b.eval(`RecalroAuth.ready.then(()=>true)`)));await A.sleep(300);
for(const n of [1,2])await fetch(API+"/auth/v1/signup",{method:"POST",body:JSON.stringify({email:mail(n),password:PW})});
await login(A,1);await play(A,"physics.vault.ohms-law");await A.eval(`R.formulas.toggleBookmark?R.formulas.toggleBookmark("chem.vault.moles"):0`);await A.eval(`R.state.formulaQuest.bookmarks["chem.vault.moles"]=R.state.formulaQuest.bookmarks["chem.vault.moles"]||new Date().toISOString();R.save()`);
t.ok(await flush(A)==="ok","saved to the database");let a=await st(A),c=await cloud(A);t.ok(c.rows===1&&c.act===a.n&&c.xp===a.xp&&a.xp>0,"the database row matches this device",[a.n,a.xp,c]);
// Interrupted session.
await A.eval(`R.formulas.start({kind:"recall",node:"physics.vault.ohms-law/recall",formula:"physics.vault.ohms-law",formulas:["physics.vault.ohms-law"],title:"x"})`);await A.waitFor(".fqs-card");await A.eval(`(async()=>{for(let i=0;i<2;i++){await __fq.answer(true);__fq.next();await new Promise(r=>setTimeout(r,50))}})()`);await A.sleep(200);const mid=await st(A);await flush(A);
await reload(A);let x=await st(A);t.ok(JSON.stringify(x.active)===JSON.stringify(mid.active)&&x.xp===mid.xp&&x.dupes===0,"after a reload the session resumes at the same step with the same XP",[mid.active,x.active,mid.xp,x.xp]);
// Second device.
await login(B,1);const b1=await st(B);x=await st(A);t.ok(["xp","n","streak"].every(k=>b1[k]===x[k])&&["nodes","marks","cards","active","ach"].every(k=>JSON.stringify(b1[k])===JSON.stringify(x[k])),"a second device shows the same progress, bookmarks, revision schedule, streak and badges",[x,b1]);
// The same unfinished session on both.
const fin=b=>b.eval(`(async()=>{R.go("formulas/session");await new Promise(r=>setTimeout(r,500));await __fq.run()})()`);
await Promise.all([fin(A),fin(B)]);await A.sleep(200);const sa=await st(A),sb=await st(B);t.ok(await flush(A)==="ok"&&await flush(B)==="ok"&&await flush(A)==="ok","both devices can save");
let ya=await st(A),yb=await st(B);t.ok(ya.dupes===0&&ya.xp===Math.max(sa.xp,sb.xp)&&yb.xp===ya.xp,"the same session finished on two devices pays XP once",[sa.xp,sb.xp,ya.xp,yb.xp]);
// Different work at the same time.
await Promise.all([play(A,"physics.vault.charge"),play(B,"chem.vault.moles")]);const p=await st(A),q=await st(B);await flush(A);await flush(B);await flush(A);ya=await st(A);yb=await st(B);
t.ok(["physics.vault.charge/learn","chem.vault.moles/learn"].every(n=>ya.nodes.includes(n)&&yb.nodes.includes(n)),"different work on two devices is merged",[ya.nodes,yb.nodes]);t.ok(ya.n===yb.n&&ya.dupes===0&&ya.xp===yb.xp,"both devices agree afterwards",[ya.n,yb.n,ya.xp,yb.xp,p.xp,q.xp]);
// A conflict in the middle of a session must not lose the place.
await A.eval(`R.formulas.start({kind:"apply",node:"physics.vault.charge/apply",formula:"physics.vault.charge",formulas:["physics.vault.charge"],title:"x"})`);await A.waitFor(".fqs-card");await A.eval(`(async()=>{await __fq.answer(true);__fq.next()})()`);await play(B,"maths.vault.gradient");await flush(B);await flush(A);await A.eval(`__fq.run()`);await A.sleep(150);x=await st(A);t.ok(x.nodes.includes("physics.vault.charge/apply")&&x.nodes.includes("maths.vault.gradient/learn")&&x.dupes===0,"a merge during a session keeps the session going",x.nodes);await flush(A);
// Retry of one answer.
t.ok(await A.eval(`(()=>{const f={id:"physics.vault.charge",subject:"physics",name:"x"},o={f,skill:"recall",item:"z",correct:true,session:"s",id:"retry-test"};const n=R.state.activity.length,a=R.formulas.answer(o,false),b=R.formulas.answer(o,false);return a.xp>=0&&b.xp===0&&R.state.activity.filter(x=>x.id==="retry-test").length===1})()`),"sending the same answer twice counts once");await flush(A);
// Connection lost, then the tab closes.
await fetch(API+"/__offline?on=1");await play(A,"physics.vault.resistors-series");t.ok(await flush(A)!=="ok","saving fails while offline, and says so");const off=await st(A);await fetch(API+"/__offline?on=0");await play(B,"physics.vault.wave-speed");await flush(B);
await reload(A);await A.sleep(500);x=await st(A);t.ok(x.nodes.includes("physics.vault.resistors-series/learn")&&x.nodes.includes("physics.vault.wave-speed/learn")&&x.dupes===0,"work done offline survives closing the tab, and joins newer cloud work",[off.nodes.length,x.nodes]);
// Exam half-way, on another device.
await flush(A);await A.eval(`R.go("formulas/exam")`);await A.waitFor("[data-start]");await A.eval(`document.querySelector("[data-start]").click()`);await A.waitFor(".fqx [data-input]");await A.eval(`__fq.fillExam(true)`);await A.eval(`document.querySelector("[data-nx]").click()`);await A.sleep(200);await flush(A);
await reload(B);x=await st(B);const ax=await st(A);t.ok(x.exam&&x.exam[0]===ax.exam[0]&&x.exam[1]===1,"an exam in progress can be continued on another device",[ax.exam,x.exam]);
// Sign out, other account, isolation.
const before=await st(B),uid=await B.eval(`RecalroAuth.currentUser().id`);await B.eval(`RecalroAuth.signOut()`);await B.sleep(600);await login(B,2);x=await st(B);t.ok(x.n===0&&!x.nodes.length&&!x.marks.length&&!x.exam,"another account on the same device starts empty",x);
await play(B,"eng.vault.stress");await flush(B);c=await cloud(B);t.ok(c.rows===1,"an account can read only its own row",c);
t.ok(await B.eval(`(async()=>{const c=RecalroSupabase.client,r=await c.from("user_app_state").update({state:{hacked:true}}).eq("user_id","${uid}").select("user_id"),i=await c.from("user_app_state").insert({user_id:"${uid}",state:{}}),g=await c.from("user_app_state").select("state").eq("user_id","${uid}");return (r.data||[]).length===0&&!!i.error&&(g.data||[]).length===0})()`),"it can't read, change or create another account's row");
const anon=await fetch(API+"/rest/v1/user_app_state?select=user_id",{headers:{apikey:"x"}});t.ok(anon.status===401||anon.status===403,"signed-out requests are refused",anon.status);
await B.eval(`RecalroAuth.signOut()`);await B.sleep(600);await login(B,1);x=await st(B);t.ok(x.xp===before.xp&&x.nodes.length===before.nodes.length&&!x.nodes.includes("eng.vault.stress/learn"),"signing back in restores everything",[before.xp,x.xp]);
console.log("exc",JSON.stringify([...A.exc(),...B.exc()]).slice(0,600),"fails",t.end());await Promise.all([A.close?.(),B.close?.()]);process.exit(0);
