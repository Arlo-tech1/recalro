export * from "./lib.mjs";import {browser as B0} from "./lib.mjs";/*DBGWAIT*/
export async function browser(p){const b=await B0(p),w=b.waitFor;b.waitFor=async(s,ms)=>{try{return await w(s,ms)}catch(e){console.log("STUCK",s,await b.eval(`JSON.stringify([location.hash,document.querySelector("#view")?.innerText.slice(0,200),[...document.querySelectorAll("dialog[open]")].map(d=>d.innerText)])`),JSON.stringify(b.logs.slice(-4)));await b.close?.();process.exit(1)}};return b}
/* Runs in the page: answers the current step through the visible controls. */
export const HELP=`window.__fq={
 async maps(first){const F=R.formulas,o=new Map(),all=new Map();for(const p of F.paths())all.set(p.id,await F.bundle(p.id));for(const [id,f] of Object.entries(F.index().formulas))o.set(id,all.get(f.path).get(id));if(first&&all.has(first))for(const [k,v] of all.get(first))o.set(k,v);return o},
 async q(){const a=R.state.formulaQuest.active;if(!a)return null;const s=a.steps[a.i];if(!s)return null;if(s.t!=="q")return{t:s.t};return RecalroFormulaQuiz.build(s,await this.maps(a.path))},
 tap(sel){const e=(document.querySelector('#view '+sel)||document.querySelector('dialog[open] '+sel));if(!e)throw Error("no "+sel);if(e.disabled)throw Error("disabled "+sel);e.click()},
 build(e){const M=RecalroFormulaMath,me=this;const up=()=>me.tap('[data-act=right]');
  const prec=x=>x.op==="+"||x.op==="-"||x.neg?1:x.op==="*"?2:9;
  const wr=(x,m)=>{if(prec(x)<m){me.tap('[data-tpl=par]');go(x);up()}else go(x)};
  const go=x=>{ if(x.n!=null){if(document.querySelector('#view [data-num="'+x.n+'"]'))me.tap('[data-num="'+x.n+'"]');else for(const c of String(x.n))me.tap(c==='.'?'[data-num="."]':'[data-num="'+c+'"]')}
   else if(x.v)me.tap('[data-sym="'+x.v+'"]');
   else if(x.neg){me.tap('[data-op="-"]');wr(x.neg,2)}
   else if(x.fn){me.tap(x.fn==="sqrt"?'[data-tpl=root]':'[data-fn='+x.fn+']');go(x.a);up()}
   else if(x.op==="/"){ /* start inside brackets-free slot: empty fraction */ const b=document.querySelector('.fe-screen');me.tap('[data-tpl=frac]');const t=document.querySelector('.fe-r.is-on').closest('.fe-ft');if(!t){me.tap('[data-act=undo]');throw Error('frac took a top')}go(x.a);up();go(x.b);up()}
   else if(x.op==="^"){wr(x.a,9);me.tap('[data-tpl=pow]');go(x.b);up()}
   else{wr(x.a,x.op==="*"?2:1);me.tap('[data-op="'+x.op+'"]');wr(x.b,x.op==="*"?3:x.op==="-"?2:1)}};
  go(e)},
 async fill(q,right=true){const $=s=>document.querySelector('#view '+s);
  if(q.kind==="options"){this.tap('[data-opt="'+q.options.findIndex(o=>!!o.ok===right)+'"]')}
  else if(q.kind==="match"){const ids=q.left.map(l=>l.id),to=right?ids:[ids[1],ids[0],...ids.slice(2)];ids.forEach((id,i)=>{this.tap('[data-l="'+id+'"]');this.tap('[data-r="'+to[i]+'"]')})}
  else if(q.kind==="order"){(right?q.order:[...q.order].reverse()).forEach(i=>this.tap('[data-add="'+i+'"]'))}
  else if(q.kind==="number"){const n=$('#fqNum')||$('input[inputmode],input[type=text]');n.value=right?String(+q.answer.toPrecision(5))+(q.unit&&q.unit!=="°"?" "+q.unit:""):String(q.answer*3+1);n.dispatchEvent(new Event('input',{bubbles:true}))}
  else{if($('[data-act=clear]'))$('[data-act=clear]').click();if(right){const names=q.type==="derive"?["x"]:[...q.f.vars.map(v=>v.s),"x"];this.build(RecalroFormulaMath.parse(q.target,names))}else this.tap('[data-sym]')}},
 async fillExam(right){const x=R.state.formulaQuest.exam;this.m=await this.maps();const q=RecalroFormulaQuiz.build(x.steps[x.i],this.m);await this.fill(q,right);return q.kind+":"+q.type},
 async answer(right=true){const q=await this.q();const $=s=>document.querySelector('#view '+s);
  if(q.t){$('[data-next]').click();return q.t}
  if($('[data-hide]'))$('[data-hide]').click();
  if(q.kind==="options"){const i=q.options.findIndex(o=>!!o.ok===right);this.tap('[data-opt="'+i+'"]')}
  else if(q.kind==="match"){const ids=q.left.map(l=>l.id),to=right?ids:[ids[1],ids[0],...ids.slice(2)];ids.forEach((id,i)=>{this.tap('[data-l="'+id+'"]');this.tap('[data-r="'+to[i]+'"]')})}
  else if(q.kind==="order"){(right?q.order:[...q.order].reverse()).forEach(i=>this.tap('[data-add="'+i+'"]'))}
  else if(q.kind==="number"){const n=$('#fqNum');n.value=right?String(+q.answer.toPrecision(5))+(q.unit&&q.unit!=="°"?" "+q.unit:""):String(q.answer*3+1);n.dispatchEvent(new Event('input',{bubbles:true}))}
  else{if($('[data-act=clear]'))$('[data-act=clear]').click();if(right){const names=q.type==="derive"?["x"]:[...q.f.vars.map(v=>v.s),"x"];this.build(RecalroFormulaMath.parse(q.target,names))}else this.tap('[data-sym]')}
  const c=$('[data-check]');if(c){if(c.disabled)throw Error('check disabled '+q.type);c.click()}
  const f=document.querySelector('.fqs-foot');return {type:q.type,kind:q.kind,skill:q.skill,f:q.f.id,good:f.classList.contains('is-good'),bad:f.classList.contains('is-bad'),why:f.querySelector('.fqs-fb p')?.textContent}},
 next(){const n=document.querySelector('#view [data-next]');n&&n.click()},
 async run(right=()=>true){const out=[];for(let i=0;i<60;i++){if(document.querySelector('.fqs-end'))break;const r=await this.answer(right(i));out.push(r);await new Promise(z=>setTimeout(z,40));if(r.type)this.next();await new Promise(z=>setTimeout(z,40))}return out}
};true`;
/* Overflow, contrast, tap size and broken maths on the page being shown. */
export const audit=theme=>`(()=>{const P=c=>{const m=c.match(/[\\d.]+/g).map(Number);if(/^color\\(srgb/.test(c))return[m[0]*255,m[1]*255,m[2]*255,m[3]??1];return[m[0],m[1],m[2],m[3]??1]},mix=(f,g)=>[0,1,2].map(i=>f[i]*f[3]+g[i]*(1-f[3])).concat(1),L=c=>{const a=c.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*a[0]+.7152*a[1]+.0722*a[2]};
 const low=new Set,small=new Set;for(const e of document.querySelectorAll("#view *")){const s=getComputedStyle(e),r=e.getBoundingClientRect();if(!r.width||s.visibility==="hidden"||e.closest("[disabled],[aria-hidden=true],.sr-only,.katex-mathml"))continue;
  if(e.matches("button,a.btn,input,select,summary")&&!e.closest("p,.sr-only")&&(r.height<24||r.width<24)&&!e.closest("label"))small.add(e.className+" "+Math.round(r.width)+"x"+Math.round(r.height));
  if(![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;let bg=[0,0,0,0],n=e,img=false;const st=[];while(n){const c=getComputedStyle(n);if(c.backgroundImage!=="none"&&!/url/.test(c.backgroundImage)&&n!==document.body&&n.id!=="view")img=true;const x=P(c.backgroundColor);if(x[3]>0)st.push(x);if(x[3]===1)break;n=n.parentElement}
  if(img)continue;let g=${theme==="dark"?"[16,24,27,1]":"[255,255,255,1]"};for(const x of st.reverse())g=mix(x,g);let fg=P(s.color);let op=1;for(let q=e;q;q=q.parentElement)op*=+getComputedStyle(q).opacity;if(op<.99)continue;fg=mix(fg,g);const a=L(fg),d=L(g),k=(Math.max(a,d)+.05)/(Math.min(a,d)+.05),big=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.6&&+s.fontWeight>=700);if(k<(big?3:4.5)-.03)low.add(k.toFixed(2)+" "+e.className+" "+e.textContent.trim().slice(0,24))}
 return JSON.stringify({over:document.documentElement.scrollWidth-innerWidth,low:[...low].slice(0,6),small:[...small].slice(0,5),kx:document.querySelectorAll(".katex-error").length,nan:/NaN|undefined/.test(document.querySelector("#view").innerText)})})()`;
