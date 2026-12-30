/* Formula Quest with one real test account:  E2E_URL=http://127.0.0.1:PORT/ node tests/e2e/one-account.mjs <file with EMAIL= and PASSWORD=> [debug port]
   Uses that account only. Stops before writing anything if the account already holds study progress, unless an earlier run cleared it.
   Never prints the email or password. */
import fs from "node:fs";
const {browser,T,HELP,URL0}=await import("./fqlib.mjs");
const v=Object.fromEntries(fs.readFileSync(process.argv[2],"utf8").split(/\r?\n/).filter(l=>/^\s*[A-Z]+\s*=/.test(l)).map(l=>[l.slice(0,l.indexOf("=")).trim(),l.slice(l.indexOf("=")+1).trim()]));
if(!v.EMAIL||!v.PASSWORD){console.log("Add EMAIL and PASSWORD to the file first.");process.exit(2)}
const cfg=await(await fetch(new URL("api/config",URL0))).json(),port=+(process.argv[3]||9801),t=T("one account");
const signIn=async()=>{const r=await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`,{method:"POST",headers:{apikey:cfg.supabaseKey,"content-type":"application/json"},body:JSON.stringify({email:v.EMAIL,password:v.PASSWORD})}),b=await r.json();if(!r.ok){console.log("Sign-in refused:",b.error_code||b.msg||b.error_description||r.status);process.exit(2)}return b};
const s0=await signIn(),rest=(q,o={})=>fetch(`${cfg.supabaseUrl}/rest/v1/${q}`,{...o,headers:{apikey:cfg.supabaseKey,authorization:`Bearer ${s0.access_token}`,"content-type":"application/json"}});
// Read only: is this account safe to use?
const rows=await(await rest(`user_app_state?select=user_id,state&user_id=eq.${s0.user.id}`)).json(),old=rows[0]?.state?.activity||[];
const seen=process.argv[2]+".cleared",cleared=fs.existsSync(seen)&&fs.readFileSync(seen,"utf8")===s0.user.id;
if(!Array.isArray(rows)||(!cleared&&old.length)){console.log(`STOPPED: this account has ${old.length} study records from before these tests, so it may be a real student's. Nothing was written.`);process.exit(3)}
fs.writeFileSync(seen,s0.user.id); // later runs may reuse this account
const [A,B]=await Promise.all([browser(port),browser(port+1)]);await A.viewport(390,844,true);await B.viewport(1100,800,false);
const ready=async b=>{for(let i=0;i<150&&!await b.eval("!!(window.RecalroAuth&&window.RecalroSupabase?.client&&window.R&&R.onboarding&&document.readyState==='complete')",900).catch(()=>false);i++)await b.sleep(100);await b.sleep(400)};
const helpers=async b=>{await b.eval(HELP);await b.eval(`R.celebrate=()=>{};R.toast=()=>{};0`)};
const open=async b=>{await b.goto(URL0);await b.eval(`localStorage.setItem("recalro-library","preview")`);await b.goto(URL0);await ready(b);await b.eval(`RecalroAuth.ready.then(()=>true)`)};
const login=async b=>{await b.eval(`(async()=>{await RecalroAuth.signIn(${JSON.stringify(v.EMAIL)},${JSON.stringify(v.PASSWORD)});await RecalroAuth.ensureProfile();await RecalroCloudSync.activate(RecalroAuth.currentUser().id);R.state.onboarding={v:1,kind:"existing",whatsNew:9};openApp("formulas")})()`).catch(()=>{throw new Error("sign-in failed in the browser")});await b.waitFor(".fq-home",20000);await helpers(b)};
const reload=async b=>{await b.eval(`window.__old=1`);await b.send("Page.reload",{});for(let i=0;i<150&&await b.eval("!!window.__old").catch(()=>true);i++)await b.sleep(100);await ready(b);for(let i=0;i<150&&!await b.eval("!!RecalroAuth.currentUser()&&!!R.formulas?.index()&&!!R.state.formulaQuest").catch(()=>false);i++)await b.sleep(100);await b.sleep(1200);await b.eval(`openApp("formulas")`);await b.waitFor(".fq-home",20000);await helpers(b)};
const flush=b=>b.eval(`RecalroCloudSync.flush().then(()=>"ok",e=>e.message)`);
const st=async b=>JSON.parse(await b.eval(`(()=>{const s=R.state,q=s.formulaQuest,ids=s.activity.map(a=>a.id);return JSON.stringify({xp:s.activity.reduce((n,a)=>n+(a.xp||0),0),n:ids.length,dupes:ids.length-new Set(ids).size,nodes:Object.keys(q.nodes).filter(k=>q.nodes[k].at).sort(),marks:Object.keys(q.bookmarks).sort(),active:q.active&&[q.active.id,q.active.i]})})()`));
const cloud=async()=>{const d=await(await rest("user_app_state?select=user_id,state")).json(),a=d[0]?.state.activity||[];return{rows:d.length,mine:d[0]?.user_id===s0.user.id,n:a.length,xp:a.reduce((n,x)=>n+(x.xp||0),0)}};
const play=async(b,f)=>{await b.eval(`R.formulas.start({kind:"learn",node:"${f}/learn",formula:"${f}",formulas:["${f}"],title:"x"});0`);await b.sleep(250);await b.eval(`[...document.querySelectorAll("dialog[open] button")].find(x=>/Start the new/.test(x.textContent))?.click()`);await b.sleep(350);await b.waitFor(".fqs-card",20000);await b.eval(`__fq.run(()=>true)`);await b.sleep(150)};
try{
await Promise.all([open(A),open(B)]);await login(A);t.ok(true,"real sign-in works");
await play(A,"physics.vault.ohms-law");await A.eval(`R.state.formulaQuest.bookmarks["chem.vault.moles"]=new Date().toISOString();R.save();0`);
t.ok(await flush(A)==="ok","progress saves");let a=await st(A),c=await cloud();t.ok(c.n===a.n&&c.xp===a.xp&&a.xp>0,"the saved copy matches this device",[a.n,a.xp,c]);
t.ok(c.rows===1&&c.mine,"the account sees only its own progress row",c.rows);
await A.eval(`R.formulas.start({kind:"recall",node:"physics.vault.ohms-law/recall",formula:"physics.vault.ohms-law",formulas:["physics.vault.ohms-law"],title:"x"});0`);await A.waitFor(".fqs-card");await A.eval(`(async()=>{await __fq.answer(true);__fq.next()})()`);await A.sleep(200);const mid=await st(A);await flush(A);await reload(A);let x=await st(A);
t.ok(JSON.stringify(x.active)===JSON.stringify(mid.active)&&x.xp===mid.xp&&x.dupes===0,"after a reload the challenge resumes at the same step",[mid,x]);
await login(B);let y=await st(B);t.ok(["xp","n","nodes","marks","active"].every(k=>JSON.stringify(y[k])===JSON.stringify(x[k])),"a second device shows the same progress",[x,y]);
await Promise.all([play(A,"physics.vault.charge"),play(B,"maths.vault.gradient")]);await flush(A);await flush(B);await flush(A);x=await st(A);y=await st(B);
t.ok(["physics.vault.charge/learn","maths.vault.gradient/learn"].every(n=>x.nodes.includes(n)&&y.nodes.includes(n))&&x.xp===y.xp&&x.dupes===0,"different work on two devices is combined, with XP counted once",[x,y]);
const net=o=>A.send("Network.emulateNetworkConditions",{offline:o,latency:0,downloadThroughput:-1,uploadThroughput:-1});
await A.eval(`R.formulas.start({kind:"learn",node:"physics.vault.wave-speed/learn",formula:"physics.vault.wave-speed",formulas:["physics.vault.wave-speed"],title:"x"});0`);await A.sleep(600);await A.eval(`[...document.querySelectorAll("dialog[open] button")].find(x=>/Start the new/.test(x.textContent))?.click()`);await A.waitFor(".fqs-card");
await net(true);await A.eval(`__fq.run(()=>true)`);t.ok(await flush(A)!=="ok","saving fails while offline, and says so");await net(false);await reload(A);await flush(A);await flush(B);y=await st(B);x=await st(A);t.ok(x.nodes.includes("physics.vault.wave-speed/learn")&&(await cloud()).n===x.n,"work done offline is saved once back online",[x.n,(await cloud()).n]);
await flush(B);const before=await st(A);await A.eval(`RecalroAuth.signOut()`);await A.sleep(900);t.ok(!await A.eval(`!!RecalroAuth.currentUser()`),"sign-out works");await login(A);x=await st(A);t.ok(x.xp===before.xp&&x.nodes.length===before.nodes.length,"signing back in restores everything",[before.xp,x.xp]);
const anon=await fetch(`${cfg.supabaseUrl}/rest/v1/user_app_state?select=user_id&limit=1`,{headers:{apikey:cfg.supabaseKey}}),body=await anon.json().catch(()=>null);t.ok(!anon.ok||(Array.isArray(body)&&!body.length),"signed-out visitors can read nothing",anon.status);
}catch(e){t.ok(false,"stopped early",String(e.message).slice(0,200))}
const fails=t.end();console.log("page errors",A.exc().length+B.exc().length,"fails",fails);await Promise.all([A.close(),B.close()]);process.exit(fails?1:0);
