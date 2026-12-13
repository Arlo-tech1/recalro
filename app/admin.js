/* Restricted administration workspace. Database RPCs enforce authorization independently of UI. */
(()=>{
  "use strict";
  const R=window.R, esc=R.esc, ui=R.ui;
  const fmt=n=>Number(n||0).toLocaleString();
  const mb=n=>(Number(n||0)/1048576).toFixed(2)+" MiB";
  const date=v=>v?new Date(v).toLocaleDateString():"Not recorded";
  const btn=(label,action,extra="")=>'<button type="button" class="btn btn-soft btn-sm" data-admin-action="'+esc(action)+'" '+extra+'>'+esc(label)+'</button>';
  async function rpc(name,args={}){
    const db=await window.RecalroSupabase?.ready;
    if(!db)throw new Error("Sign in to Recalro.");
    const {data,error}=await db.rpc(name,args);
    if(error)throw new Error(error.message||"Request failed.");
    return data;
  }
  R.reportLibraryResource=share=>R.formDialog({
    title:"Report this resource",description:"Report inaccurate, unauthorised or private content to Recalro moderators. Please do not include sensitive personal information.",
    fields:[{name:"reason",label:"Reason",type:"select",required:true,options:[["accuracy","Academic accuracy"],["copyright","Copyright or permission"],["privacy","Private information"],["other","Other"]]},{name:"details",label:"Additional details",type:"textarea",maxLength:500,placeholder:"Optional: explain the issue (500 characters maximum)"}],
    submitLabel:"Submit report",onSubmit:async values=>{try{await rpc("recalro_submit_report",{p_document_id:share.document_id,p_reason:values.reason,p_details:values.details});R.toast("Report submitted for moderation.",{icon:"check-circle"});}catch(e){R.toast(e.message,{icon:"info"});}}
  });
  R.page("admin",{title:"Administration",render(view,ctx){
    const tabs=[["overview","Overview"],["students","Students"],["library","Library approval"],["reports","Content reports"],["health","System health"]];
    const tab=tabs.some(t=>t[0]===ctx.sub[0])?ctx.sub[0]:"overview";
    const search=String(ctx.query.q||"").slice(0,80),offset=Math.min(100000,Math.max(0,Number.parseInt(ctx.query.offset||"0",10)||0));
    view.innerHTML=ui.header({eyebrow:"Restricted workspace",title:"Administration",desc:"Manage Recalro activity, review community resources and monitor operational health.",actions:ui.link("Student workspace","dashboard",{tone:"soft"})})+'<div data-admin-root role="status">Checking administrator access...</div>';
    const root=view.querySelector("[data-admin-root]");
    let shares=[],reports=[];
    function table(headers,rows){return '<div class="admin-table-scroll"><table class="admin-table"><thead><tr>'+headers.map(h=>"<th>"+esc(h)+"</th>").join("")+'</tr></thead><tbody>'+(rows.join("")||'<tr><td colspan="'+headers.length+'">No records found.</td></tr>')+'</tbody></table></div>';}
    const cell=value=>"<td>"+esc(value??"—")+"</td>";
    const row=values=>"<tr>"+values.map(cell).join("")+"</tr>";
    function paginate(length){return '<div class="admin-toolbar">'+(offset?btn("Previous","previous"):"")+'<span class="muted">Showing '+(length?offset+1:0)+'–'+(offset+length)+'</span>'+(length===25?btn("Next","next"):"")+'</div>';}
    function metric(title,value,sub=""){return '<article class="admin-stat"><span>'+esc(title)+'</span><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></article>';}
    const routePage=(next,q=search)=>R.go("admin/"+tab+"?offset="+next+"&q="+encodeURIComponent(q));
    async function load(){
      try{
        const session=await R.librarySession();
        if(!session.moderator)throw new Error("Administrator access required.");
        const overview=await rpc("recalro_admin_overview");
        if(!view.isConnected)return;
        root.removeAttribute("role");
        root.innerHTML='<nav class="admin-nav" aria-label="Administration sections">'+tabs.map(([id,label])=>'<a class="btn btn-'+(id===tab?"primary":"soft")+' btn-sm" href="#/app/admin/'+id+'" '+(id===tab?'aria-current="page"':"")+'>'+esc(label)+'</a>').join("")+'</nav><div class="admin-toolbar"><span class="muted">Live database snapshot · '+esc(new Date(overview.database_checked_at).toLocaleString())+'</span>'+btn("Refresh","refresh")+'</div><section data-admin-content aria-live="polite">Loading...</section>';
        const body=root.querySelector("[data-admin-content]");
        if(tab==="overview"){
          body.innerHTML='<div class="admin-metrics">'+metric("Registered students",fmt(overview.students),fmt(overview.new_students_7d)+" joined in 7 days")+metric("Recent sign-ins",fmt(overview.signins_7d),"Last sign-in in past 7 days")+metric("AI requests today",fmt(overview.requests_today),"Recorded quota usage, UTC")+metric("AI requests · 7 days",fmt(overview.requests_7d),"Not token costs")+metric("Pending approvals",fmt(overview.pending_shares),"Shared Library")+metric("Open reports",fmt(overview.open_reports),"Awaiting moderation")+metric("Storage",mb(overview.storage_bytes),fmt(overview.ready_documents)+" ready PDFs")+metric("Pending uploads",fmt(overview.pending_documents),fmt(overview.orphan_objects)+" unmatched objects")+'</div><div class="admin-columns"><section class="admin-panel"><h2>AI activity by feature</h2>'+table(["Feature","Requests · 7 days"],(overview.usage_by_feature||[]).map(x=>row([x.feature,fmt(x.requests)])))+'</section><section class="admin-panel"><h2>Student provider groups</h2>'+table(["Group","Students"],(overview.provider_groups||[]).map(x=>row(["Group "+x.provider_slot,fmt(x.students)])))+'<p class="muted">Group membership does not prove that separate API keys are configured.</p></section></div>';
        }else if(tab==="students"){
          const data=await rpc("recalro_admin_students",{p_search:search,p_offset:offset});
          if(!view.isConnected)return;
          body.innerHTML='<section class="admin-panel"><h2>Student directory</h2><p class="muted">Search registered students and inspect sign-in dates, provider assignments and recorded AI usage. No passwords, emails or private study content are displayed.</p><form data-admin-search class="admin-toolbar"><label>Search name or username <input type="search" maxlength="80" name="q" value="'+esc(search)+'"></label><button type="submit" class="btn btn-primary btn-sm">Search</button></form>'+table(["Student","Username","Role","Registered","Last sign-in","AI group","Requests · 7d"],data.map(x=>row([x.display_name||"Unnamed student",x.username||"—",x.is_admin?"Administrator":"Student",date(x.created_at),date(x.last_sign_in_at),x.provider_slot??"Unassigned",fmt(x.requests_7d)])))+paginate(data.length)+'</section>';
        }else if(tab==="library"){
          shares=await R.libraryShares({review:true});
          if(!view.isConnected)return;
          body.innerHTML='<section class="admin-panel"><h2>Pending submissions</h2><p class="muted">Download and inspect every PDF before approving. Check the course, academic accuracy, copyright and personal information.</p>'+table(["Resource","Course / session","Submitted","Actions"],shares.map((s,i)=>'<tr>'+cell(s.title)+cell([s.course_code,s.academic_session].filter(Boolean).join(" · "))+cell(date(s.created_at))+'<td><div class="admin-actions">'+btn("PDF","download",'data-index="'+i+'"')+btn("Approve","approved",'data-index="'+i+'"')+btn("Reject","rejected",'data-index="'+i+'"')+'</div></td></tr>'))+'</section>';
        }else if(tab==="reports"){
          reports=await rpc("recalro_admin_reports",{p_offset:offset});
          if(!view.isConnected)return;
          body.innerHTML='<section class="admin-panel"><h2>Reported content</h2><p class="muted">Resolve, dismiss or remove a shared listing. Removal does not delete the original private PDF.</p>'+table(["Resource","Reason / details","Status","Reported","Decision"],reports.map((s,i)=>'<tr>'+cell(s.title||"Withdrawn resource")+cell(s.reason+(s.details?" — "+s.details:""))+cell(s.status)+cell(date(s.created_at))+'<td>'+(s.status==="open"?'<div class="admin-actions">'+btn("Resolve","resolved",'data-index="'+i+'"')+btn("Dismiss","dismissed",'data-index="'+i+'"')+(s.resource_status==="approved"?btn("Remove listing","remove",'data-index="'+i+'"'):"")+'</div>':esc(date(s.reviewed_at)))+'</td></tr>'))+paginate(reports.length)+'</section>';
        }else{
          let health=null;
          try{const r=await fetch("/api/health",{cache:"no-store",signal:AbortSignal.timeout(8000)});if(r.ok)health=await r.json();}catch{}
          if(!view.isConnected)return;
          body.innerHTML='<div class="admin-metrics">'+metric("Database","Connected","Admin query succeeded")+metric("Application API",health?.ok?"Responding":"Unavailable","Live health endpoint")+metric("OpenAI configuration",health?.aiConfigured?"Present":"Not confirmed","Configuration only; no provider call")+metric("Supabase configuration",health?.supabaseConfigured?"Present":"Not confirmed","Configuration only")+metric("Library storage",mb(overview.storage_bytes),fmt(overview.ready_documents)+" ready PDFs")+metric("Unmatched objects",fmt(overview.orphan_objects),"Scheduled cleanup handles eligible orphans")+'</div><section class="admin-panel"><h2>Operational notes</h2><p>Health indicators are point-in-time checks, not uptime or provider availability monitoring. AI quota records are not billing totals. Use Vercel and Supabase dashboards for runtime errors and scheduled cleanup history.</p></section>';
        }
      }catch(e){if(view.isConnected){root.setAttribute("role","alert");root.textContent=e.message||"Unable to open administration.";}}
    }
    root.addEventListener("submit",e=>{const f=e.target.closest("[data-admin-search]");if(f){e.preventDefault();routePage(0,f.elements.q.value);}});
    root.addEventListener("click",async e=>{
      const b=e.target.closest("[data-admin-action]");if(!b||b.disabled)return;
      const action=b.dataset.adminAction,index=Number(b.dataset.index);
      if(action==="previous"){routePage(Math.max(0,offset-25));return;}if(action==="next"){routePage(offset+25);return;}
      b.disabled=true;
      try{
        if(action==="refresh"){await load();return;}
        if(action==="download"){await R.downloadSharedPdf(shares[index]);return;}
        if(["approved","rejected"].includes(action)){if(await R.reviewLibraryShare(shares[index].document_id,action))await load();return;}
        if(["resolved","dismissed","remove"].includes(action)){
          const report=reports[index];if(!report)return;
          const ok=await R.confirm({title:action==="remove"?"Remove shared listing?":"Confirm report decision?",body:action==="remove"?"The resource will no longer be listed for other students. Its owner's private file remains intact.":"This records the moderation decision.",confirmLabel:action==="remove"?"Remove listing":"Confirm"});
          if(ok){await rpc("recalro_admin_review_report",{p_id:report.id,p_decision:action});await load();}
        }
      }catch(e){R.toast(e.message||"Action failed.",{icon:"info"});}finally{b.disabled=false;}
    });
    load();
  }});
})();