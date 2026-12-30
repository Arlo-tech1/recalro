/* Slow phone: 6x slower processor, slow 4G.  node tests/e2e/perf.mjs <debug port> [preview|published] */
import {browser,T} from "./fqlib.mjs"; import fs from "node:fs"; import {gzipSync} from "node:zlib";
const ROOT=new URL("../../",import.meta.url).pathname,gz=u=>{const f=ROOT+decodeURIComponent(new URL(u).pathname).slice(1);try{const x=fs.readFileSync(f);return /\.(js|css|html|json|svg)$/.test(f)?gzipSync(x).length:x.length}catch{return 0}};
const [,,port,lib="preview"]=process.argv,t=T("perf "+lib),b=await browser(+port);await b.viewport(360,720,true);
await b.boot({lib,route:"dashboard",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`});
await b.eval(`localStorage.setItem("recalro-library","${lib}")`);
await b.send("Network.enable",{});await b.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:1.6e6/8,uploadThroughput:750e3/8});await b.send("Emulation.setCPUThrottlingRate",{rate:6});
const watch=`window.__long=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>__long.push(Math.round(e.duration)))).observe({type:"longtask"});`;
await b.eval(watch);
const step=async(name,act,ready,max)=>{await b.eval(`__long.length=0;window.__t=performance.now();${act};1`);const ok=await b.waitFor(ready,20000),ms=await b.eval(`Math.round(performance.now()-__t)`);await b.sleep(700);const r=[ms,await b.eval(`Math.max(0,...__long)`)];t.ok(ok&&r[0]<=max,`${name}: ${r[0]} ms, longest freeze ${r[1]} ms (limit ${max} ms)`)};
if(lib==="preview"){
  await step("first visit to Formula Quest",`R.go("formulas")`,".fq-home",8000);
  const long=await b.eval(`R.formulas.paths().map(p=>[R.formulas.pathFormulas(p).length,p.id]).sort((a,c)=>c[0]-a[0])[0].join(" ")`);console.log("longest path:",long);
  await step("longest path",`R.go("formulas/path/${long.split(" ")[1]}")`,".fq-node",3000);
  await step("Formula Book",`R.go("formulas/book")`,"#view input[type=search]",5000);
  await step("search as you type",`(()=>{const i=document.querySelector("#view input[type=search]");i.value="energy";i.dispatchEvent(new Event("input",{bubbles:true}))})()`,"#view a[href*='formulas/formula']",1500);
  await step("start a challenge",`R.formulas.start({kind:"learn",formula:"physics.vault.speed",formulas:["physics.vault.speed"],title:"x"})`,".fqs-card",6000);
  await step("demonstration",`R.formulas.start({kind:"sim",formula:"physics.vault.speed",formulas:["physics.vault.speed"],title:"x"})`,".fqs input[type=range]",6000);
  const fr=JSON.parse(await b.eval(`(async()=>{const r=document.querySelector(".fqs input[type=range]");const g=[];let p=performance.now();for(let i=0;i<60;i++){r.value=+r.min+(r.max-r.min)*(i/60);r.dispatchEvent(new Event("input",{bubbles:true}));await new Promise(requestAnimationFrame);const n=performance.now();g.push(n-p);p=n}g.sort((a,c)=>a-c);return JSON.stringify([Math.round(g[30]),Math.round(g[57])])})()`));
  t.ok(fr[0]<50,`dragging a slider: typical frame ${fr[0]} ms, worst 5% ${fr[1]} ms`);
  await b.sleep(1800); // confetti from the demonstration, started before the setting changed
  await b.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  for(const rt of ["formulas","formulas/path/mechanics","formulas/book","formulas/progress"]){await b.eval(`R.go("${rt}")`);await b.sleep(900);const m=JSON.parse(await b.eval(`JSON.stringify([matchMedia("(prefers-reduced-motion: reduce)").matches,document.getAnimations().filter(a=>a.playState==="running"&&(a.effect.getComputedTiming().duration||0)*(a.effect.getComputedTiming().iterations||1)>200).map(a=>(a.animationName||a.transitionProperty)+" "+(a.effect.target?.className||""))])`));t.ok(m[0]&&!m[1].length,`reduced motion: nothing keeps moving on ${rt}`,m)}
}
for(const cold of [true,false]){await b.send("Network.setCacheDisabled",{cacheDisabled:cold});await b.eval(`location.hash="#/app/dashboard"`);await b.send("Page.reload",{});await b.sleep(300);await b.waitFor("#app",30000);for(let i=0;i<200&&!await b.eval(`document.readyState==="complete"`).catch(()=>false);i++)await b.sleep(100);
  const r=JSON.parse(await b.eval(`(()=>{const n=performance.getEntriesByType("navigation")[0],f=performance.getEntriesByName("first-contentful-paint")[0],q=performance.getEntriesByType("resource");return JSON.stringify([Math.round(f?.startTime||0),Math.round(n.loadEventEnd),q.length,Math.round(q.reduce((a,e)=>a+e.encodedBodySize,0)/1024),q.filter(e=>/formula/.test(e.name)).map(e=>e.name.replace(/.*\\//,"").replace(/\\?.*/,"")+" "+Math.round(e.encodedBodySize/1024)),q.map(e=>e.name)])})()`));const z=r[5].filter(u=>u.startsWith("http")).map(u=>[gz(u),new URL(u).pathname.split("/").pop()]).sort((a,c)=>c[0]-a[0]);console.log(`${cold?"cold":"warm"} start: first paint ${r[0]} ms, loaded ${r[1]} ms, ${r[2]} files, ${r[3]} KB; formula files:`,r[4].join(", ")||"none","; compressed total",Math.round(z.reduce((a,x)=>a+x[0],0)/1024),"KB; largest",z.slice(0,5).map(x=>x[1]+" "+Math.round(x[0]/1024)).join(", "))}
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
