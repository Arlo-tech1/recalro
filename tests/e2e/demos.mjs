/* Every formula's demonstration, with each slider at both ends and the middle: node demos.mjs port */
import {browser} from "./fqlib.mjs";
const b=await browser(+process.argv[2]);await b.viewport(390,844,true);await b.boot({lib:"preview",route:"formulas",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`});await b.waitFor(".fq-home");
const r=JSON.parse(await b.eval(`(async()=>{const seen=new Set(),bad=[];let moves=0,still=[];
for(const p of R.formulas.paths())for(const f of (await R.formulas.bundle(p.id)).values()){if(seen.has(f.id))continue;seen.add(f.id);document.querySelector("#demoHost")?.remove();const host=document.createElement("div");host.id="demoHost";document.querySelector("#view").append(host);const s=R.formulaSim(host,f,{tasks:true});await new Promise(r=>setTimeout(r,20));const first=host.innerText;let changed=false;
 for(const i of host.querySelectorAll("input[type=range]"))for(const v of [i.min,i.max,(+i.min+ +i.max)/2]){i.value=v;i.dispatchEvent(new Event("input",{bubbles:true}));moves++;await new Promise(r=>setTimeout(r,4));if(host.innerText!==first)changed=true;if(/NaN|undefined|Infinity/.test(host.innerText+host.innerHTML))bad.push(f.id+" at "+v+": "+(host.innerText+" "+host.innerHTML).match(/.{40}(NaN|undefined|Infinity).{20}/s)?.[0])}
 if(!changed)still.push(f.id);if(!host.querySelector("svg,canvas"))bad.push(f.id+" draws nothing");s.stop()}
return JSON.stringify({n:seen.size,moves,bad:[...new Set(bad)].slice(0,20),still})})()`));
console.log(JSON.stringify(r),"exc",JSON.stringify(b.exc()).slice(0,800));await b.close?.();process.exit(0);
