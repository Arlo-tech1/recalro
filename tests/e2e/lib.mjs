import { launch } from "./cdp.mjs"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const TMP=path.join(os.tmpdir(),"recalro-e2e");
export const S=(process.env.SHOTS||path.join(TMP,"shots"))+"/"; fs.mkdirSync(S,{recursive:true});
export const URL0=process.env.E2E_URL||"http://127.0.0.1:5178/";
export async function browser(port){ const b=await launch({port,profile:path.join(TMP,`p${port}-${Date.now()}`)});
  b.boot=async({name="Alex Morgan",id="u-1",created="2027-01-05T10:00:00Z",fresh=true,lib="published",route="dashboard",theme="light",seed="",email="t@example.test"}={})=>{
    await b.goto(URL0); await b.waitFor("#app"); 
    await b.eval(`(()=>{${fresh?"localStorage.clear();":""}localStorage.setItem("recalro-library","${lib}");localStorage.setItem("recalro-theme","${theme}");return true})()`);
    await b.goto(URL0);
    for(let i=0;i<80&&!await b.eval("!!(window.RecalroAuth&&window.R&&R.onboarding&&typeof openApp==='function'&&document.readyState==='complete')");i++)await b.sleep(100); await b.eval(`(()=>{const u={id:"${id}",email:"${email}",name:"${name}",raw:{created_at:"${created}"}};window.RecalroAuth.currentUser=()=>u;R.state.profile.displayName=R.state.profile.displayName||"${name}";${seed};R.save({localOnly:true});openApp("${route}");return true})()`); await b.sleep(300); };
  b.key=async(key,code=key,mod=0)=>{const vk={Escape:27,Tab:9,ArrowRight:39,ArrowLeft:37,Enter:13," ":32}[key]||0;await b.send("Input.dispatchKeyEvent",{type:"rawKeyDown",key,code,windowsVirtualKeyCode:vk,modifiers:mod});if(key==="Enter"||key===" ")await b.send("Input.dispatchKeyEvent",{type:"char",text:key==="Enter"?"\r":" ",key});await b.send("Input.dispatchKeyEvent",{type:"keyUp",key,code,windowsVirtualKeyCode:vk});await b.sleep(120);};
  b.exc=()=>b.logs.filter(l=>/^EXC|failed to render|listener failed/.test(l));
  return b; }
export const T=(name)=>{let f=0;return{ok(c,m,x=""){console.log(`${c?"PASS":"FAIL"} ${name}: ${m}${c?"":" "+JSON.stringify(x)}`);if(!c)f++;},end(){return f}}};
export const tipState=`(()=>{const t=document.querySelector(".ob-tip"),s=document.querySelector(".ob-spot");if(!t)return null;const a=t.getBoundingClientRect(),c=s.getBoundingClientRect();const cen=document.querySelector(".ob-layer").classList.contains("is-centred");const ox=Math.min(a.right,c.right)-Math.max(a.left,c.left),oy=Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top);return{title:t.querySelector("h2")?.textContent,n:t.querySelector(".ob-count")?.textContent,cen,overlap:!cen&&ox>1&&oy>1?[Math.round(ox),Math.round(oy)]:0,inView:a.left>=0&&a.right<=innerWidth+.5&&a.top>=0&&a.bottom<=innerHeight+.5,spotIn:cen||(c.top>=0&&c.bottom<=innerHeight+1&&c.left>=0&&c.right<=innerWidth+1),scrollW:document.documentElement.scrollWidth-innerWidth,clip:t.scrollHeight-t.clientHeight,small:[...t.querySelectorAll("button")].filter(b=>b.getBoundingClientRect().height<39.5).map(b=>b.textContent),spot:[c.left,c.top,c.width,c.height].map(Math.round)}})()`;
