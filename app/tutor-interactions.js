(()=>{"use strict";const R=window.R,esc=R.esc;
const reasoningRuns=new WeakMap();
const reasoningPhrases=["Waiting for the tutor…","Preparing your response…","Still working…"];
const reduced=()=>Boolean(R.reducedMotion?.());
R.reasoningMarkup=()=>'<span class="rt-reasoning"><span class="rt-mark" aria-hidden="true"></span><span class="rt-status" role="status">Preparing your request…</span><span data-reasoning-text aria-hidden="true">Preparing your request…</span></span>';
function renderReasoning(el,text,mode="swap"){
  const previous=reasoningRuns.get(el);if(previous)previous();
  el.dataset.mode=mode;
  if(reduced()||mode==="none"){el.textContent=text;return;}
  if(mode==="cascade"){
    el.replaceChildren();
    text.split(/(\s+)/).forEach((part,i)=>{if(!part.trim()){el.append(document.createTextNode(part));return;}const word=document.createElement("span");word.className="rt-word";word.style.setProperty("--rt-word-delay",Math.min(180,i*24)+"ms");word.textContent=part;el.append(word);});
    reasoningRuns.set(el,()=>{el.textContent=text;reasoningRuns.delete(el);});
    return;
  }
  if(mode==="scramble"){
    const start=performance.now(),chars=Array.from(text),alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ",duration=180;let frame=0;
    const finish=()=>{cancelAnimationFrame(frame);el.textContent=text;reasoningRuns.delete(el);};
    const tick=now=>{if(!el.isConnected||reduced()||now-start>=duration){finish();return;}const progress=(now-start)/duration;el.textContent=chars.map((c,i)=>/[a-z]/i.test(c)&&i/chars.length>progress?alphabet[(i+Math.floor(progress*22))%alphabet.length]:c).join("");frame=requestAnimationFrame(tick);};
    reasoningRuns.set(el,finish);el.textContent=text;frame=requestAnimationFrame(tick);return;
  }
  el.textContent=text;
  const animation=el.animate?.([{opacity:.15,transform:"translateY(4px)"},{opacity:1,transform:"translateY(0)"}],{duration:220,easing:"cubic-bezier(.2,.8,.2,1)"});
  reasoningRuns.set(el,()=>{animation?.cancel();reasoningRuns.delete(el);});
}
R.setReasoningText=(root,text,mode="none",announce=true)=>{const el=root.querySelector("[data-reasoning-text]");if(!el)return;renderReasoning(el,text,mode);if(announce){const status=root.querySelector(".rt-status");if(status)status.textContent=text;}};
R.startReasoning=(root,{mode="cycle",interval=1800,phrases=reasoningPhrases}={})=>{
  const el=root.querySelector("[data-reasoning-text]");if(!el)return()=>{};
  const labels=Array.isArray(phrases)&&phrases.length?phrases.map(String):reasoningPhrases;
  const modes=["cascade","swap","scramble"];let i=0,stopped=false;
  const stop=()=>{if(stopped)return;stopped=true;clearInterval(timer);reasoningRuns.get(el)?.();};
  const timer=setInterval(()=>{if(!root.isConnected){stop();return;}const selected=mode==="cycle"?modes[i%modes.length]:modes.includes(mode)?mode:"swap";renderReasoning(el,labels[i++%labels.length],selected);},Math.max(400,Number(interval)||1800));
  return stop;
};
const voiceLabels={idle:"Voice assistant ready",connecting:"Connecting to the voice tutor",listening:"Listening to your microphone",thinking:"Waiting for the tutor's response",speaking:"Tutor speaking",muted:"Microphone muted",error:"Voice connection unavailable"};
const voiceMeters=new WeakMap();
R.voiceVisualizerMarkup=({size="md",bars=9}={})=>{
  size=["sm","md","lg"].includes(size)?size:"md";
  const count=Math.min(15,Math.max(5,Math.round(Number(bars)||9))),middle=(count-1)/2;
  return '<div class="rv-wave" role="img" aria-label="'+voiceLabels.idle+'" data-state="idle" data-size="'+size+'">'+Array.from({length:count},(_,i)=>{const angle=i/count*Math.PI*2-Math.PI/2,x=(i-middle)*128/(count-1);return '<i aria-hidden="true"'+(i===Math.floor(middle)?' data-center':'')+' style="--n:'+i+';--x:'+Math.round(x)+'px;--ox:'+Math.round(Math.cos(angle)*31)+'px;--oy:'+Math.round(Math.sin(angle)*31)+'px;--bar:6px;--en:'+(1-Math.abs(i-middle)/Math.max(1,middle)*.6)+'"></i>';}).join("")+'</div>';
};
R.updateVoiceVisualizer=(host,state,level)=>{
  const el=host?.querySelector(".rv-wave");if(!el)return;
  const active=Object.hasOwn(voiceLabels,state)?state:"idle",changed=el.dataset.state!==active;
  let meter=voiceMeters.get(el);if(!meter){meter={bars:[...el.querySelectorAll("i")],amp:0,heights:[]};voiceMeters.set(el,meter);}
  if(changed){el.dataset.state=active;el.setAttribute("aria-label",voiceLabels[active]);meter.amp=0;}
  const wave=active==="listening"||active==="speaking",simulate=wave&&level==null&&!reduced();
  if(el.dataset.simulated!==String(simulate))el.dataset.simulated=String(simulate);
  if(!wave){meter.amp=0;return;}
  const target=reduced()?.22:simulate?.32:Math.min(1,Math.max(0,Number(level)||0));
  meter.amp=target>=meter.amp?target:meter.amp+(target-meter.amp)*.46;
  if(target===0&&meter.amp<.015)meter.amp=0;
  const middle=(meter.bars.length-1)/2;
  meter.bars.forEach((bar,i)=>{const envelope=1-Math.abs(i-middle)/Math.max(1,middle)*.6;const height=Math.round(6+meter.amp*70*envelope);if(meter.heights[i]!==height){bar.style.setProperty("--bar",height+"px");meter.heights[i]=height;}});
};
R.tutorInteractionMarkup=(m,idx)=>{const q=m.interaction;if(!q||!["quiz","choice"].includes(q.kind)||typeof q.question!=="string"||!Array.isArray(q.options)||q.options.length<2||q.options.length>5||q.options.some(v=>typeof v!=="string"))return "";if(q.kind==="quiz"&&(!Number.isInteger(q.correct)||q.correct<0||q.correct>=q.options.length))return "";const picked=Number.isInteger(m.interactionResult)?m.interactionResult:null,done=picked!==null;return '<section class="tw-iq"><div class="tw-iq-kicker">'+(q.kind==="quiz"?"KNOWLEDGE CHECK":"CHOOSE HOW TO CONTINUE")+'</div><fieldset><legend>'+esc(q.question)+'</legend>'+q.options.map((option,i)=>'<label class="tw-iq-option '+(done&&q.kind==="quiz"&&i===q.correct?"is-correct":done&&i===picked?"is-selected":"")+'" style="--i:'+i+'"><input type="radio" name="tutor-question-'+idx+'" value="'+i+'" '+(i===picked?"checked ":"")+(done?"disabled":"")+'><span class="tw-iq-letter">'+String.fromCharCode(65+i)+'</span><span>'+esc(option)+'</span></label>').join("")+'</fieldset>'+(done?'<div class="tw-iq-feedback" role="status"><b>'+esc(q.kind==="choice"?"Selected: "+q.options[picked]:picked===q.correct?"Correct answer":"Review this answer")+'</b>'+(q.kind==="quiz"?'<p>'+esc(q.explanation||"")+'</p><small>AI-generated practice. Verify important answers.</small>':"")+'</div>'+(q.kind==="quiz"?'<button type="button" class="btn btn-soft btn-sm" data-iq-next>Next question →</button>':""):'<button type="button" class="btn btn-primary btn-sm" data-iq-check disabled>'+(q.kind==="quiz"?"Check answer":"Continue")+'</button>')+'</section>';};
})();