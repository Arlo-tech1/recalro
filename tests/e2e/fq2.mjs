import {browser,T,HELP,S} from "./fqlib.mjs";
const [,,port,w,h,theme]=process.argv,tag=`${w}${theme==="dark"?"d":""}`;const t=T("screens "+tag),b=await browser(+port);await b.viewport(+w,+h,+w<800);
await b.boot({lib:"preview",route:"formulas",seed:`R.state.onboarding={v:1,kind:"existing",whatsNew:9};R.state.theme="${theme}"`});
await b.eval(`document.body.classList.toggle("dark",${theme==="dark"})`);
await b.waitFor(".fq-home");await b.eval(HELP);await b.eval(`window.__cel=[];R.celebrate=o=>__cel.push(o.title)`);
await b.shot(S+`g-${tag}-home0.png`);
await b.eval(`R.go("formulas/path/mechanics")`);await b.waitFor(".fq-node.is-current");await b.sleep(900);await b.shot(S+`g-${tag}-path0.png`);
await b.eval(`document.querySelector(".fq-node.is-current").click()`);await b.waitFor("dialog[open] [data-go]");await b.sleep(500);await b.shot(S+`g-${tag}-sheet.png`);
await b.eval(`document.querySelector("dialog[open] [data-go]").click()`);await b.waitFor(".fqs-card");await b.sleep(400);
let r=await b.eval(`__fq.run()`);await b.sleep(700);await b.shot(S+`g-${tag}-end.png`);
for(let k=0;k<2;k++){await b.eval(`document.querySelector("[data-nextnode]").click()`);await b.waitFor(".fqs-card");await b.sleep(500);if(k===0)await b.shot(S+`g-${tag}-build.png`);r=await b.eval(`__fq.run(i=>${k===0}||i>2)`);await b.sleep(500)}
await b.shot(S+`g-${tag}-endmiss.png`);
for(const [n,rt] of [["path","formulas/path/mechanics"],["home","formulas"],["formula","formulas/formula/physics.vault.speed"],["rev","formulas/revision"],["weak","weakness"],["mem","memory"],["review","review"],["learn","learn"],["tiers","leaderboards"],["ach","achievements"],["dash","dashboard"],["quests","quests"]]){await b.eval(`window.scrollTo(0,0);R.go("${rt}")`);await b.sleep(900);await b.shot(S+`g-${tag}-${n}.png`);
 const o=await b.eval(`document.documentElement.scrollWidth-innerWidth`);t.ok(o<=0,n+" no overflow",o)}
t.ok(await b.eval(`document.body.innerText.length>50&&!!document.querySelector('a[href="#/app/formulas"]')`),"nav entry");
console.log(await b.eval(`JSON.stringify(__cel)`));console.log("exc",JSON.stringify(b.exc()),"fails",t.end());await b.close?.();process.exit(0);
