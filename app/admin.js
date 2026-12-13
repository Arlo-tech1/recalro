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
  R.page("admin",{title:"Administration",render(){location.replace("/admin.html");}});
})();
