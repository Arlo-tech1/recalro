'use strict';
// Only one bounded, validated interactive block is accepted. Never render provider HTML.
function parseTutorInteraction(raw){
 const source=String(raw||''), pattern=/\x60{3}recalro-interaction[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}/gi;
 const matches=[...source.matchAll(pattern)];const answer=source.replace(pattern,'').trim();
 if(matches.length!==1||matches[0][1].length>5000)return {answer:answer||'Please ask the tutor for another question.',interaction:null};
 try{
 const data=JSON.parse(matches[0][1]),clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
 if(!data||!['quiz','choice'].includes(data.kind)||!Array.isArray(data.options)||data.options.length<2||data.options.length>5)return {answer:answer||'Please ask for another question.',interaction:null};
 const question=clean(data.question,500),options=data.options.map(x=>clean(x,220));if(!question||options.some(x=>!x)||new Set(options.map(x=>x.toLowerCase())).size!==options.length)return {answer:answer||'Please ask for another question.',interaction:null};
 const interaction={kind:data.kind,question,options};
 if(data.kind==='quiz'){if(!Number.isInteger(data.correct)||data.correct<0||data.correct>=options.length||!clean(data.explanation,1200))return {answer:answer||'Please ask for another question.',interaction:null};interaction.correct=data.correct;interaction.explanation=clean(data.explanation,1200);}
 return {answer:answer||(data.kind==='quiz'?'Try this knowledge check.':'Choose how you would like to continue.'),interaction};
 }catch{return {answer:answer||'Please ask the tutor for another question.',interaction:null};}
}
module.exports={parseTutorInteraction};