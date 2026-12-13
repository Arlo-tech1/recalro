'use strict';
// Exact conversational messages need no generative provider, network quota, or model inference.
function greetingReply(message,mode,attachment,interactive){
  if(attachment||interactive||!['ask','simple',undefined,null,''].includes(mode))return null;
  const text=String(message||'').trim().toLowerCase().replace(/[.!]+$/,'').trim();
  if(/^(hi|hello|hey|hiya|hey there|hello there|good morning|good afternoon|good evening)$/.test(text))
    return {answer:"Hello! I'm Recalro, your study companion. What would you like to learn today?",interaction:null,follow:["Explain a concept","Test my knowledge","Help me make a study plan"]};
  if(/^(thanks|thank you|thank you very much|thanks a lot)$/.test(text))
    return {answer:"You're welcome! Let me know if you'd like to keep studying.",interaction:null,follow:[]};
  return null;
}
function simpleTutorQuestion(message,mode,attachment,interactive){
  const text=String(message||'').trim();
  if(attachment||interactive||!['ask','simple'].includes(mode)||text.length>110)return false;
  if(/\b(why|how|compare|derive|prove|calculate|solve|steps?|detailed|explain|difference|versus|and|or)\b/i.test(text))return false;
  return /^(?:what (?:is|are)|define|meaning of)\s+[\p{L}\p{M}\s'-]{2,95}[?.!]?$/iu.test(text);
}
function tutorGenerationConfig(model,outputLimit,simple){
  const supportsMinimal=/^(?:gemma-4-|gemini-3\.5-flash-lite(?:$|-))/.test(model);
  return simple&&supportsMinimal?{maxOutputTokens:Math.min(outputLimit,384),thinkingConfig:{thinkingLevel:'MINIMAL',includeThoughts:false}}:{maxOutputTokens:outputLimit};
}
// Withhold the interaction fence and even its partial opening prefix until parsing completes.
const marker='\x60\x60\x60recalro-interaction';
function visibleTutorPrefix(raw){
  const lower=raw.toLowerCase(),start=lower.indexOf(marker);
  if(start!==-1)return raw.slice(0,start);
  for(let i=Math.min(marker.length-1,lower.length);i>0;i--)if(lower.endsWith(marker.slice(0,i)))return raw.slice(0,-i);
  return raw;
}
function stripIncompleteInteraction(raw){
  const pattern=/\x60{3}recalro-interaction[ \t]*\r?\n[\s\S]*?\r?\n\x60{3}/gi;
  const matches=[...raw.matchAll(pattern)];
  const end=matches.length?matches[matches.length-1].index+matches[matches.length-1][0].length:0;
  const tail=raw.slice(end),start=tail.toLowerCase().indexOf(marker);
  return start<0?raw:raw.slice(0,end+start);
}
async function* readGeminiEvents(body){
  const decoder=new TextDecoder();let buffer='';
  const parse=frame=>{const data=frame.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');return data&&data!=='[DONE]'?JSON.parse(data):null;};
  for await(const chunk of body){
    buffer+=decoder.decode(chunk,{stream:true});let match;
    while((match=/\r?\n\r?\n/.exec(buffer))){const frame=buffer.slice(0,match.index);buffer=buffer.slice(match.index+match[0].length);const value=parse(frame);if(value)yield value;}
    if(buffer.length>1000000)throw new Error('The AI returned an oversized response.');
  }
  buffer+=decoder.decode();if(buffer.trim()){const value=parse(buffer);if(value)yield value;}
}
function providerError(status){
  const message=status===429?'The AI is at its usage limit. Please try again later.':status===404?'The configured AI model is unavailable. Please contact support.':status===401||status===403?'AI access is not configured correctly. Please contact support.':status===400?'The AI could not process this request. Please try a different file or topic.':'The AI provider is temporarily unavailable. Please try again.';
  return Object.assign(new Error(message),{status:status===429?429:502,upstreamStatus:status});
}
async function streamTutorProvider({model,body,key,signal,onDelta,timeoutMs=55000}){
  let raw='',sent=0,finishReason,usage={};
  const timeout=AbortSignal.timeout(timeoutMs),combined=signal?AbortSignal.any([signal,timeout]):timeout;
  try{
    const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':streamGenerateContent?alt=sse',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify(body),signal:combined});
    if(!response.ok)throw providerError(response.status);
    if(!response.body)throw new Error('The AI returned no response stream.');
    for await(const event of readGeminiEvents(response.body)){
      if(event.error)throw providerError(Number(event.error.code)||502);
      if(event.usageMetadata)usage=event.usageMetadata;
      const candidate=event.candidates?.[0];if(!candidate)continue;
      if(candidate.finishReason)finishReason=candidate.finishReason;
      for(const part of candidate.content?.parts||[])if(!part.thought&&typeof part.text==='string')raw+=part.text;
      if(raw.length>180000)throw new Error('The AI response exceeded its size limit.');
      const visible=visibleTutorPrefix(raw);
      if(visible.length>sent){onDelta(visible.slice(sent));sent=visible.length;}
    }
    if(finishReason!=='STOP')throw Object.assign(new Error('The AI response was incomplete. Please continue or try again.'),{status:502});
    if(!raw.trim())throw Object.assign(new Error('The AI returned no answer. Please try again.'),{status:502});
    return {raw:stripIncompleteInteraction(raw),usage,finishReason};
  }catch(error){
    if(timeout.aborted&&!signal?.aborted)throw Object.assign(new Error('The AI took too long to respond. Please try again.'),{status:504});
    throw error;
  }
}
module.exports={greetingReply,simpleTutorQuestion,tutorGenerationConfig,visibleTutorPrefix,stripIncompleteInteraction,readGeminiEvents,streamTutorProvider};
