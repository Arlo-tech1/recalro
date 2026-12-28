/* Shared server/browser format boundary. Provider interaction data is not chat text. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.R.tutorResponseFormat=api;
})(typeof window!=="undefined"?window:globalThis,function(){
  "use strict";
  const fallback="Please ask the tutor for another question.";
  const labels=["recalro-interaction","json","jsonc","application/json"];
  const opening=/^[ \t]{0,3}(\x60{3,}|~{3,})[ \t]*([^\r\n]*)$/;
  const jsonStart=/^[ \t]*\{/;
  const clean=(x,n)=>typeof x==="string"?x.trim().slice(0,n):"";
  function validate(data){
    if(!data||!["quiz","choice"].includes(data.kind)||!Array.isArray(data.options)||data.options.length<2||data.options.length>5)return null;
    const question=clean(data.question,500),options=data.options.map(x=>clean(x,220));
    if(!question||options.some(x=>!x)||new Set(options.map(x=>x.toLowerCase())).size!==options.length)return null;
    const result={kind:data.kind,question,options};
    if(data.kind==="quiz"){
      if(!Number.isInteger(data.correct)||data.correct<0||data.correct>=options.length||!clean(data.explanation,1200))return null;
      result.correct=data.correct;result.explanation=clean(data.explanation,1200);
    }
    return result;
  }
  function looksLikeInteraction(body){
    const text=body.trimStart();
    if(!text.startsWith("{"))return false;
    return /["']kind["']\s*:\s*["'](?:choice|quiz)(?:["']|$)/i.test(text)||
      (/["']question["']\s*:/i.test(text)&&/["']options["']\s*:/i.test(text));
  }
  function parseBlock(body){
    if(body.length>5000)return null;
    try{return validate(JSON.parse(body));}catch{return null;}
  }
  function objectEnd(source,start){
    let depth=0,quoted=false,escaped=false;
    for(let i=start;i<source.length;i++){
      const ch=source[i];
      if(quoted){
        if(escaped)escaped=false;
        else if(ch==="\\")escaped=true;
        else if(ch==='"')quoted=false;
      }else if(ch==='"')quoted=true;
      else if(ch==="{")depth++;
      else if(ch==="}"&&--depth===0)return i+1;
    }
    return -1;
  }
  function scan(value){
    const source=String(value??""),blocks=[],lines=[];
    const re=/[^\r\n]*(?:\r\n|\n|\r|$)/g;
    for(const m of source.matchAll(re)){
      if(!m[0])continue;
      lines.push({start:m.index,end:m.index+m[0].length,text:m[0].replace(/[\r\n]+$/,""),terminated:/[\r\n]$/.test(m[0])});
    }
    let hold=source.length,unfinished=-1;
    function add(start,end,body,complete,metadata){
      blocks.push({start,end,body,complete,metadata});
      hold=Math.min(hold,start);
      if(!complete)unfinished=unfinished<0?start:Math.min(unfinished,start);
    }
    for(let i=0;i<lines.length;i++){
      const line=lines[i],match=opening.exec(line.text);
      if(!line.terminated&&/^[ \t]{0,3}(?:\x60{1,2}|~{1,2})$/.test(line.text)){
        hold=Math.min(hold,line.start);break;
      }
      if(match){
        const fence=match[1],label=match[2].trim().toLowerCase().split(/\s+/)[0]||"";
        const reserved=label==="recalro-interaction"||/\brecalro-interaction\b/.test(match[2].toLowerCase());
        const generic=!label||labels.slice(1).includes(label);
        if(!line.terminated){
          if(reserved||generic||labels.some(x=>x.startsWith(label)))hold=Math.min(hold,line.start);
          if(reserved||generic)add(line.start,source.length,"",false,reserved);
          break;
        }
        let j=i+1;
        const closing=new RegExp("^[ \\t]{0,3}"+fence[0]+"{"+fence.length+",}[ \\t]*$");
        while(j<lines.length&&!closing.test(lines[j].text))j++;
        const complete=j<lines.length,end=complete?lines[j].end:source.length;
        const body=source.slice(line.end,complete?lines[j].start:source.length);
        const metadata=reserved||(generic&&looksLikeInteraction(body));
        if(metadata||(generic&&!complete))add(line.start,end,body,complete,metadata);
        if(!complete)break;
        i=j;continue;
      }
      if(jsonStart.test(line.text)){
        const start=line.start+line.text.indexOf("{");
        const after=source.slice(start+1).trimStart();
        // Bare object payloads can be streamed by a model that ignores the fence instruction.
        // Do not mistake mathematical sets or ordinary prose for JSON.
        if(after&&after[0]!=='"'&&after[0]!=="}")continue;
        const end=objectEnd(source,start),complete=end!==-1,body=source.slice(start,complete?end:source.length);
        const metadata=looksLikeInteraction(body);
        if(metadata||!complete)add(line.start,complete?end:source.length,body,complete,metadata);
        if(!complete)break;
        while(i+1<lines.length&&lines[i+1].start<end)i++;
      }
    }
    return {source,blocks,hold,unfinished};
  }
  function visibleTutorPrefix(raw){const s=scan(raw);return s.source.slice(0,s.hold);}
  function stripIncompleteInteraction(raw){
    const s=scan(raw);return s.unfinished<0?s.source:s.source.slice(0,s.unfinished);
  }
  function inspect(raw){
    const s=scan(raw);
    let cursor=0,answer="";
    const metadata=s.blocks.filter(b=>b.metadata);
    for(const b of s.blocks){
      answer+=s.source.slice(cursor,b.start);cursor=b.end;
    }
    answer+=s.source.slice(cursor);
    const interaction=metadata.length===1&&metadata[0].complete?parseBlock(metadata[0].body):null;
    return {answer:s.blocks.length?answer.trim():s.source,interaction,hasMetadata:metadata.length>0,incomplete:s.unfinished>=0,removed:s.blocks.length>0};
  }
  function parseTutorInteraction(raw){
    const result=inspect(raw);
    return {answer:result.answer.trim()||(result.interaction?(result.interaction.kind==="quiz"?"Try this knowledge check.":"Choose how you would like to continue."):fallback),interaction:result.interaction};
  }
  return {visibleTutorPrefix,stripIncompleteInteraction,inspect,parseTutorInteraction,validate};
});
