import fs from "fs"; import {createRequire} from "module"; const r=createRequire(new URL("../../app/x.js",import.meta.url)); const Z=r("./formula-quiz.js"),M=r("./formula-math.js");
const D=new URL("../../data/library-preview/formulas/",import.meta.url).pathname;const bad=new Map;let n=0;
for(const file of fs.readdirSync(D).filter(f=>!["index.json","book.json"].includes(f))){const b=JSON.parse(fs.readFileSync(D+file)),map=new Map(b.formulas.map(f=>[f.id,f]));
 for(const f of b.formulas)for(const kind of ["calcs","practice","exam","apply"])for(let s=1;s<=15;s++)for(const sp of Z.plan(kind,[f],s,{limit:8})){const q=Z.build(sp,map);if(q.kind!=="number")continue;const u=q.unit&&q.unit!=="°"?" "+q.unit:"";
  for(const [k,v] of [["5sf",String(+q.answer.toPrecision(5))+u],["3sf",String(+q.answer.toPrecision(3))+u],["nounit",String(+q.answer.toPrecision(4))]]){n++;const g=Z.grade(q,v);if(!g.ok)bad.set(f.id+" "+k,[v,q.answer,g.why,q.prompt.slice(0,90)])}
  const g=Z.grade(q,String(q.answer*3+1));if(g.ok)bad.set(f.id+" wrongok",[q.answer])}}
console.log(n,bad.size);for(const [k,v] of [...bad].slice(0,25))console.log(k,JSON.stringify(v));
