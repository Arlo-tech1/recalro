import fs from "fs"; import {createRequire} from "module"; const r=createRequire(new URL("../../app/x.js",import.meta.url)); const Z=r("./formula-quiz.js"),M=r("./formula-math.js");
const D=new URL("../../data/library-preview/formulas/",import.meta.url).pathname; let n=0,bad={},ex={};const add=(k,m)=>{bad[k]=(bad[k]||0)+1;(ex[k]=ex[k]||new Set).size<14&&ex[k].add(m)};
for(const file of fs.readdirSync(D).filter(f=>!["index.json","book.json"].includes(f))){const b=JSON.parse(fs.readFileSync(D+file)); const map=new Map(b.formulas.map(f=>[f.id,f]));
 for(const f of b.formulas)for(const kind of ["learn","recall","apply","focus","mastery","calcs","practice","exam","revise","timed"])for(let seed=1;seed<=12;seed++)for(const spec of Z.plan(kind,[f],seed,{limit:8})){n++;let s;try{s=Z.build(spec,map)}catch(e){add("throw",f.id+" "+spec.type+" "+e.message);continue}
  const J=JSON.stringify({...s,f:0});if(/undefined|NaN|null,|Infinity/.test(J.replace(/"[a-zA-Z]+":null/g,"")))add("undef",f.id+" "+spec.type);
  if(s.kind==="options"){const h=s.options.map(o=>o.html);if(new Set(h).size!==h.length)add("dupe",f.id+" "+spec.type+" "+h.join(" | "));if(h.length<3)add("few",f.id+" "+spec.type+h.length)}
  if(s.kind==="number"){const a=Math.abs(s.answer);if(!(a>0))add("zero",f.id+" "+s.prompt);if(/\d\.\d{6,}/.test(s.prompt))add("longdec",f.id+" "+s.prompt);if(a>1e6||a<1e-3)add("mag",f.id+" "+s.answer.toPrecision(3)+(s.unit||""))
   if(s.unit==="K"&&s.answer<0&&!f.vars.find(v=>v.diff))add("negK",f.id);if(spec.type==="calc"&&/η|prob/i.test(s.prompt)&&s.answer>1)add("eff",f.id)}
 }}
console.log(n,bad);for(const k in ex)console.log(k,[...ex[k]].join("\n   "));
