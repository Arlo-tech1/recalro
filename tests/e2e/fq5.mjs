import {browser,T,HELP,S} from "./fqlib.mjs";
const [,,port=9423,part=0,of=1]=process.argv;const t=T("sims"+part),b=await browser(+port);await b.viewport(360,740,true);
await b.boot({lib:"preview",route:"formulas",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9}`});await b.waitFor(".fq-home");await b.eval(HELP);await b.eval(`R.celebrate=()=>{}`);
const ids=await b.eval(`Object.keys(R.formulas.index().formulas).filter((x,i)=>i%${of}==${part})`);let n=0,wide=[];
for(const id of ids){await b.eval(`R.formulas.start({kind:"learn",formula:"${id}",formulas:["${id}"],title:"x"})`);await b.waitFor(".fqs-card");
 const x=await b.eval(`(async()=>{const out=[];for(let i=0;i<12;i++){const q=await __fq.q();if(!q||document.querySelector(".fqs-end"))break;const o=document.documentElement.scrollWidth-innerWidth;if(o>0)out.push(["wide",q.t||q.type,o]);
  if(q.t==="sim"){const e=[...document.querySelectorAll("#view .fs input[type=range]")];if(!e.length)out.push(["nosim"]);for(const r of e)for(const v of [r.min,r.max,(+r.min+ +r.max)/2]){r.value=v;r.dispatchEvent(new Event("input",{bubbles:true}));const h=document.querySelector("#view .fs").innerHTML;if(/NaN|undefined|Infinity/.test(h))out.push(["nan",r.name,v])}}
  const a=await __fq.answer(true);if(a.type){if(!a.good)out.push(["wrong",a]);__fq.next()}await new Promise(r=>setTimeout(r,25))}out.push(document.querySelector(".fqs-end")?"end":"noend");return out})()`);
 const bad=x.filter(y=>y!=="end");if(bad.length)t.ok(false,id,bad);else n++;}
t.ok(n===ids.length,`${n} of ${ids.length} introductions and demonstrations work at 360px`);
console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
