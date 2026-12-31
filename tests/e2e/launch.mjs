/* Launch rehearsal: do ordinary students get Formula Quest by themselves?
   1. Export a clean copy (git archive), so no draft preview exists.  2. There: node tools/dev/staging/start.mjs --port 5195 --confirm
   3. E2E_URL=http://127.0.0.1:5195/ node tests/e2e/launch.mjs [debug port]
   Uses the real sign-up and log-in screens. Local staging only. */
const {browser,T,HELP,S,URL0}=await import("./fqlib.mjs");
const U=new URL(URL0),API=`http://127.0.0.1:${+U.port+1}`,t=T("launch"),run=Date.now(),PW="Test-pass-9182!",dp=+(process.argv[2]||9861);
if(!/^(127\.0\.0\.1|localhost)$/.test(U.hostname))throw new Error("Local staging only");
const mail=n=>`${n}-${run}@example.test`,api=(p,b,tok,m="POST")=>fetch(API+p,{method:m,headers:{"content-type":"application/json",...(tok?{authorization:`Bearer ${tok}`,prefer:"return=representation"}:{})},body:b&&JSON.stringify(b)});
const ready=async b=>{for(let i=0;i<150&&!await b.eval("!!(window.RecalroAuth&&window.RecalroSupabase?.client&&window.R&&R.onboarding&&document.readyState==='complete')",900).catch(()=>false);i++)await b.sleep(100);await b.eval(`RecalroAuth.ready.then(()=>1)`);await b.sleep(500)};
const until=async(b,x,ms=15000)=>{for(let i=0;i<ms/150;i++){if(await b.eval(`!!(${x})`).catch(()=>false))return true;await b.sleep(150)}return false};
const type=(b,sel,v)=>b.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(e.type==="checkbox"){if(!e.checked)e.click()}else{e.focus();e.value=${JSON.stringify(v)};e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))}})()`);
const quiet=b=>b.eval(`R.celebrate=()=>{};document.querySelectorAll("dialog[open]").forEach(d=>d.close());0`);
const logIn=async(b,n)=>{await b.eval(`openAuth("login")`);await b.sleep(400);await type(b,"#authEmail",mail(n));await type(b,"#authPassword",PW);await b.eval(`document.querySelector("#authForm").requestSubmit()`);return until(b,`RecalroAuth.currentUser()&&/#\\/app/.test(location.hash)&&document.querySelector("#view")?.innerText.length>50`)};
const signUp=async(b,n)=>{await b.eval(`openAuth("signup")`);await b.sleep(700);await type(b,"#sw-email",mail(n));await type(b,"#sw-password",PW);await type(b,"#sw-confirm",PW);await type(b,"#sw-terms");
  for(let i=0;i<9;i++){if(await b.eval(`/Check your email|next chapter/.test(document.querySelector("#signupWizard").innerText)`))return true;await b.eval(`document.querySelector("[data-next]").click()`);await b.sleep(900)}return false};
const pub=await(await fetch(new URL("data/library/formulas/index.json",URL0))).json(),count=Object.keys(pub.formulas).length;
const checkAccess=async(b,who,phone)=>{
  await quiet(b);await b.eval(`R.go("dashboard")`);t.ok(await until(b,`document.querySelector('#view .fq-slot a[href*="formulas"],#view [data-fq-slot] a[href*="formulas"]')`),`${who}: banner on the dashboard`);await b.sleep(500);await quiet(b);await b.shot(S+`launch-${who.replace(/\W+/g,"-")}-dash.png`);
  await b.eval(`R.go("learn")`);t.ok(await until(b,`document.querySelector('#view [data-fq-slot] a[href*="formulas"]')`),`${who}: banner on Learn`);
  t.ok(await b.eval(`R.NAV.some(g=>g.items.some(i=>i.route==="formulas"))`),`${who}: listed in the navigation`);
  if(phone){const seen=await b.eval(`(async()=>{const m=[...document.querySelectorAll("button,a")].find(e=>e.offsetWidth&&(/^(menu|more|open menu|open navigation)$/i.test((e.getAttribute("aria-label")||e.textContent).trim())));m?.click();await new Promise(r=>setTimeout(r,600));const l=[...document.querySelectorAll('a[href*="#/app/formulas"]')].find(e=>e.offsetWidth&&/Formula Quest/.test(e.textContent)&&!e.closest("#view"));const r=l?.getBoundingClientRect();return !!l&&r.left>=0&&r.right<=innerWidth})()`);t.ok(seen,`${who}: reachable from the phone menu`);await b.shot(S+`launch-${who.replace(/\W+/g,"-")}-menu.png`);await b.eval(`(document.querySelector('a[href="#/app/formulas"]')).click()`)}
  else{const l=await b.eval(`(()=>{const e=[...document.querySelectorAll('#sbNav a[href*="#/app/formulas"]')].find(x=>x.offsetWidth);e?.click();return !!e})()`);t.ok(l,`${who}: opens from the sidebar`)}
  t.ok(await until(b,`document.querySelector(".fq-home")`),`${who}: Formula Quest opens with no activation`);
  t.ok(await b.eval(`Object.keys(R.formulas.index().formulas).length`)===count,`${who}: gets all ${count} published formulas`);
  t.ok(!await b.eval(`!!document.querySelector(".tst-open,[class*=tester]")||/draft|preview/i.test(document.querySelector("#view").innerText)`),`${who}: no test panel or draft notices`);
  await b.eval(HELP)};
const play=async(b,f,wrong=0)=>{await b.eval(`R.formulas.start({kind:"learn",node:"${f}/learn",formula:"${f}",formulas:["${f}"],title:"x"});0`);await b.waitFor(".fqs-card",15000);await b.eval(`__fq.run(i=>i>=${wrong})`);await b.sleep(200);return b.eval(`RecalroCloudSync.flush().then(()=>"ok",e=>e.message)`)};
const st=async b=>JSON.parse(await b.eval(`JSON.stringify({id:RecalroAuth.currentUser().id,n:R.state.activity.filter(a=>a.kind==="formula").length,xp:R.state.activity.reduce((n,a)=>n+(a.xp||0),0),nodes:Object.keys(R.state.formulaQuest.nodes),cards:Object.keys(R.state.cards).filter(k=>/vault/.test(k)),mast:R.formulas.progress("physics.vault.speed").state,old:R.state.activity.filter(a=>a.id==="old-1").length})`));
const [A,B,C]=await Promise.all([0,1,2].map(i=>browser(dp+i)));await A.viewport(1280,850,false);await B.viewport(390,844,true);await C.viewport(390,844,true);
await Promise.all([A,B,C].map(async b=>{await b.goto(URL0);await ready(b)}));
// An existing student: registered earlier, with other study progress and no trace of Formula Quest.
await api("/auth/v1/signup",{email:mail("existing"),password:PW,data:{full_name:"Existing Student"}});await fetch(`${API}/__confirm?email=${mail("existing")}`);
const tok=(await(await api("/auth/v1/token?grant_type=password",{email:mail("existing"),password:PW})).json());
const ins=await api("/rest/v1/user_app_state",{user_id:tok.user.id,state:{v:2,onboarding:{v:1,kind:"existing",whatsNew:9},activity:[{id:"old-1",t:"review",at:new Date(Date.now()-864e5*3).toISOString(),xp:10}]}},tok.access_token);t.ok(ins.ok,"existing student set up with earlier study progress",ins.status);
t.ok(await signUp(A,"new-desktop"),"new student: finishes the real sign-up screens");
t.ok(!await A.eval(`!!RecalroAuth.currentUser()`)&&(await api("/auth/v1/token?grant_type=password",{email:mail("new-desktop"),password:PW})).status===400,"new student: can't sign in before confirming the email");
await fetch(`${API}/__confirm?email=${mail("new-desktop")}`);
t.ok(await signUp(B,"new-phone"),"second new student: signs up on a phone");await fetch(`${API}/__confirm?email=${mail("new-phone")}`);
for(const[b,n]of[[A,"new-desktop"],[B,"new-phone"],[C,"existing"]])t.ok(await logIn(b,n),`${n}: logs in through the normal screen`);
await checkAccess(A,"new desktop student",false);await checkAccess(B,"new phone student",true);await checkAccess(C,"existing student",true);
t.ok((await st(C)).old===1,"existing student: earlier progress is kept");
const r=[await play(A,"physics.vault.speed"),await play(B,"maths.vault.gradient",2),await play(C,"physics.vault.newton2")];t.ok(r.every(x=>x==="ok"),"all three save",r);
const [a,b2,c]=[await st(A),await st(B),await st(C)];
t.ok(new Set([a.id,b2.id,c.id]).size===3&&a.nodes.join()==="physics.vault.speed/learn"&&b2.nodes.join()==="maths.vault.gradient/learn"&&c.nodes.join()==="physics.vault.newton2/learn","each student has only their own steps",[a.nodes,b2.nodes,c.nodes]);
t.ok(a.mast!=="new"&&b2.mast==="new"&&c.mast==="new","mastery belongs to one student",[a.mast,b2.mast,c.mast]);
t.ok(a.cards.every(k=>/speed/.test(k))&&b2.cards.every(k=>/gradient/.test(k))&&c.cards.every(k=>/newton2/.test(k)),"revision schedules belong to one student",[a.cards,b2.cards,c.cards]);
for(const[b,x]of[[A,a],[B,b2],[C,c]]){const d=JSON.parse(await b.eval(`(async()=>{const {data}=await RecalroSupabase.client.from("user_app_state").select("user_id,state");return JSON.stringify([data.length,data[0].user_id,data[0].state.activity.reduce((n,a)=>n+(a.xp||0),0)])})()`));t.ok(d[0]===1&&d[1]===x.id&&d[2]===x.xp&&x.xp>0,"the database holds this student's own XP, and shows them no one else's",[d,x.xp])}
await A.eval(`RecalroAuth.signOut()`);await A.sleep(900);await A.goto(URL0);await ready(A);t.ok(await logIn(A,"new-desktop"),"signs in again");await A.eval(`R.formulas.load().then(()=>1)`);const a2=await st(A);t.ok(a2.xp===a.xp&&a2.nodes.join()===a.nodes.join(),"progress is there after signing in again",[a,a2]);
// Beta honesty, and a real report through the database.
await A.eval(`R.go("formulas/formula/physics.vault.newton2")`);await until(A,`document.querySelector(".fq-check")`);
t.ok(await A.eval(`/Not yet reviewed by an academic/.test(document.querySelector(".fq-check").innerText)&&!!document.querySelector('#sbNav a[href*="formulas"] .fq-tag')`),"labelled Beta, and as not reviewed by an academic");
await A.eval(`document.querySelector("[data-report]").click()`);await A.sleep(500);await A.eval(`(()=>{const f=document.querySelector("dialog[open] .fq-rep");f.elements.more.value="Rehearsal report";f.requestSubmit()})()`);
t.ok(await until(A,`/report was sent/.test(document.body.innerText)`),"the error report is accepted");
const tickets=async b=>JSON.parse(await b.eval(`R.opsStudent("tickets").then(x=>JSON.stringify(x))`)),mine=await tickets(A),others=await tickets(B);
t.ok(mine.length===1&&/Newton/.test(mine[0].title)&&/Rehearsal report/.test(mine[0].body)&&/physics\.vault\.newton2/.test(mine[0].body)&&others.length===0,"it is stored for staff, and only its sender can see it",[mine,others]);
await A.eval(`R.go("learn/topic/physics.newtons-second-law")`);await A.sleep(900);t.ok(!await A.eval(`/net force|worked example/i.test(document.querySelector("#view").innerText)`),"a draft lesson's address shows nothing of it");
for(const u of["content/library/formulas/physics/newton-second-law.json","content/library/topics/physics/newtons-second-law.json","data/library-preview/index.json","data/library/topics/physics.newtons-second-law.json","data/library/books/forallx-yyc/ch01.json","tools/dev/tester-panel.js"]){const x=await fetch(new URL(u,URL0));t.ok(x.status===404,`${u} is not served`,x.status)}
console.log("exc",JSON.stringify([...A.exc(),...B.exc(),...C.exc()]).slice(0,600),"fails",t.end());await Promise.all([A.close(),B.close(),C.close()]);process.exit(0);
