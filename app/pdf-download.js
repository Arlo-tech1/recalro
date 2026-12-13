/* Create branded downloads in the browser to support large source PDFs. */
(function () {
  'use strict';
  let loader;
  let examLoader;
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script'); script.src = src;
      script.onload = resolve; script.onerror = () => reject(new Error('The PDF tools could not be loaded.'));
      document.head.append(script);
    });
  }
  function loadTools() {
    if (!loader) loader = (async () => {
      if (!window.PDFLib) await loadScript('/assets/vendor/pdf-lib.min.js');
      if (!window.RecalroBrandPdf) await loadScript('/lib/branded-pdf.js');
    })().catch(error => { loader = null; throw error; });
    return loader;
  }
  async function getBytes(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('A PDF file or branding asset could not be loaded.');
    return new Uint8Array(await response.arrayBuffer());
  }
  async function examPdfBytes(options) {
    if (!examLoader) examLoader = (async () => {
      await loadTools();
      if (!window.fontkit) await loadScript('/assets/vendor/fontkit.min.js');
      if (!window.RecalroExamPdf) await loadScript('/lib/exam-pdf.js');
    })().catch(error => { examLoader = null; throw error; });
    const [, logo, regular, bold, qr] = await Promise.all([examLoader, getBytes('/assets/recalro-mark-2026.png'), getBytes('/assets/fonts/NotoSans-Regular.ttf'), getBytes('/assets/fonts/NotoSans-Bold.ttf'), getBytes('/assets/recalro-qr.png')]);
    return window.RecalroExamPdf.createExamPdf(options, { logo, regular, bold, qr }, { pdfLib:window.PDFLib, fontkit:window.fontkit });
  }
  window.R.downloadExamPdf = async (options) => {
    const bytes = await examPdfBytes(options);
    const url = URL.createObjectURL(new Blob([bytes], { type:'application/pdf' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${String(options.title || 'exam-paper').replace(/[^a-z0-9-]+/gi,'-').slice(0,100)}-recalro.pdf`;
    document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url),60000);
  };
  async function ownerId() {
    const client = await window.RecalroSupabase?.ready;
    if (!client) throw new Error("Sign in before uploading materials.");
    const { data, error } = await client.auth.getSession();
    const id = data?.session?.user?.id;
    if (error || !id || localStorage.getItem("recalro-app-state-owner") !== id) throw new Error("Wait for your account to sync, then try again.");
    return id;
  }
  function openMaterialsDb() {
    return new Promise((resolve,reject) => {
      const req = indexedDB.open("recalro-private-materials",1);
      req.onupgradeneeded = () => req.result.createObjectStore("files");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error("Private document storage is unavailable."));
    });
  }
  async function materialStore(owner,id,mode,op) {
    const db = await openMaterialsDb();
    try { return await new Promise((resolve,reject)=>{
      const tx=db.transaction("files",mode);
      const req=op(tx.objectStore("files"),[owner,id]);
      tx.oncomplete=()=>resolve(req.result);
      tx.onerror=tx.onabort=()=>reject(tx.error||new Error("Could not access this document."));
    }); } finally { db.close(); }
  }
  const TABLE="recalro_library_documents", BUCKET="recalro-library-private", VERSION=2, MAX=25*1024*1024;
  const rowMaterial=d=>({id:d.id,subject:d.subject_id,name:d.name,size:d.source_bytes,pdfSize:d.pdf_bytes,type:d.source_type,addedAt:d.created_at,text:d.extracted_text,courseCode:d.course_code,courseTitle:d.course_title,level:d.level,semester:d.semester,session:d.academic_session,branded:true,storage:"cloud"});
  const objectPath=(owner,id)=>owner+"/"+id+".pdf";
  async function cloudContext(){
    const owner=await ownerId(), db=await window.RecalroSupabase.ready;
    return {owner,db,bucket:db.storage.from(BUCKET)};
  }
  async function checkOwner(owner){if(await ownerId()!==owner)throw new Error("Account changed. Please try again.");}
  async function sha256(file){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");}
  window.R.refreshCloudMaterials=async()=>{
    const {owner,db}=await cloudContext();
    const all=[];
    for(let offset=0;;offset+=100){
      const {data,error}=await db.from(TABLE).select("*").eq("user_id",owner).eq("status","ready").order("id").range(offset,offset+99);
      if(error)throw error;
      all.push(...data);
      if(data.length<100)break;
    }
    await checkOwner(owner);
    window.R.state.materials=[...window.R.state.materials.filter(f=>f.storage!=="cloud"),...all.map(rowMaterial)];
    window.R.save({localOnly:true});
    return all.length;
  };
  async function lookup(db,owner,subject,hash){
    const {data,error}=await db.from(TABLE).select("*").eq("user_id",owner).eq("subject_id",subject).eq("source_sha256",hash).eq("template_version",VERSION).maybeSingle();
    if(error)throw error;
    return data;
  }
  async function recoverPending(db,bucket,owner,row){
    if(row.status==="ready")return rowMaterial(row);
    const {data,error}=await bucket.download(objectPath(owner,row.id));
    await checkOwner(owner);
    if(error||!data||data.size!==row.pdf_bytes)throw new Error("This upload is pending. If it remains unavailable, contact support before retrying.");
    const result=await db.from(TABLE).update({status:"ready"}).eq("id",row.id).eq("user_id",owner).select("*").single();
    if(result.error)throw result.error;
    return rowMaterial(result.data);
  }
  window.R.prepareMaterialPdf = async (file,subject) => {
    const {owner,db,bucket}=await cloudContext();
    if (!file.size || file.size>MAX) throw new Error("Choose a nonempty file under 25 MB.");
    const hash=await sha256(file); await checkOwner(owner);
    const existing=await lookup(db,owner,subject.id,hash);
    if(existing)return recoverPending(db,bucket,owner,existing);
    const title=[subject.courseCode,subject.name,file.name.replace(/\.[^.]+$/,"")].filter(Boolean).join(" - ");
    let text=null, bytes;
    if (/\.(txt|md)$/i.test(file.name) || ["text/plain","text/markdown"].includes(file.type)) {
      if(file.size>300*1024) throw new Error("Split text files larger than 300 KB.");
      text=await file.text();
      if(!text.trim()) throw new Error("This text file is empty.");
      bytes=await examPdfBytes({title,text,kind:"notes"});
    } else {
      const [,logo,qr]=await Promise.all([loadTools(),getBytes("/assets/recalro-mark-2026.png"),getBytes("/assets/recalro-qr.png")]);
      let input;
      if (/\.pdf$/i.test(file.name)||file.type==="application/pdf") input=new Uint8Array(await file.arrayBuffer());
      else if (/\.(png|jpe?g|webp)$/i.test(file.name)||["image/png","image/jpeg","image/webp"].includes(file.type)) {
        const img=await createImageBitmap(file);
        try {
          const scale=Math.min(1,2400/Math.max(img.width,img.height)), canvas=document.createElement("canvas");
          canvas.width=Math.max(1,Math.round(img.width*scale)); canvas.height=Math.max(1,Math.round(img.height*scale));
          const ctx=canvas.getContext("2d"); ctx.fillStyle="#fff"; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.filter="grayscale(1)"; ctx.drawImage(img,0,0,canvas.width,canvas.height);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.86)); if(!blob)throw new Error("Image conversion failed.");
          const pdf=await window.PDFLib.PDFDocument.create(), embedded=await pdf.embedJpg(await blob.arrayBuffer());
          const p=pdf.addPage([595.28,841.89]), factor=Math.min(595.28/embedded.width,841.89/embedded.height), w=embedded.width*factor,h=embedded.height*factor;
          p.drawImage(embedded,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h}); input=await pdf.save();
        } finally {img.close();}
      } else throw new Error("Unsupported format. Export Word or PowerPoint files as PDF first.");
      bytes=await window.RecalroBrandPdf.brandPdf(input,{logo,qr},{compact:true});
    }
    await checkOwner(owner);
    if(!bytes.length||bytes.length>MAX)throw new Error("The branded PDF exceeds 25 MB. Split the source into smaller documents.");
    if(text && new TextEncoder().encode(text).length>300*1024)throw new Error("Extracted text exceeds 300 KB.");
    const payload={user_id:owner,subject_id:subject.id,source_sha256:hash,template_version:VERSION,name:file.name.slice(0,255),source_type:(file.type||"").slice(0,150),source_bytes:file.size,pdf_bytes:bytes.length,course_code:String(subject.courseCode||"").slice(0,100),course_title:String(subject.name||"").slice(0,250),level:subject.level?String(subject.level).slice(0,20):null,semester:[1,2].includes(Number(subject.semester))?Number(subject.semester):null,academic_session:subject.session?String(subject.session).slice(0,40):null,extracted_text:text,status:"pending"};
    const inserted=await db.from(TABLE).insert(payload).select("*").single();
    if(inserted.error){
      if(inserted.error.code==="23505"){const row=await lookup(db,owner,subject.id,hash); if(row)return recoverPending(db,bucket,owner,row);}
      throw inserted.error;
    }
    const row=inserted.data,path=objectPath(owner,row.id);
    await checkOwner(owner);
    const upload=await bucket.upload(path,new Blob([bytes],{type:"application/pdf"}),{contentType:"application/pdf",upsert:false});
    if(upload.error){
      // Ambiguous network failures may have stored the object. Never delete it blindly.
      try{return await recoverPending(db,bucket,owner,row);}catch{}
      const failure=String(upload.error.statusCode||upload.error.status||"");
      if(["400","413","415","422"].includes(failure)){
        await checkOwner(owner);
        await db.from(TABLE).delete().eq("id",row.id).eq("user_id",owner).eq("status","pending");
      }
      throw new Error(upload.error.message||"Could not upload the PDF.");
    }
    await checkOwner(owner);
    const ready=await db.from(TABLE).update({status:"ready"}).eq("id",row.id).eq("user_id",owner).select("*").single();
    if(ready.error)throw ready.error;
    return rowMaterial(ready.data);
  };
  window.R.downloadMaterialPdf=async material=>{
    const {owner,db,bucket}=await cloudContext();
    let blob;
    if(material.storage==="cloud"){
      const row=await db.from(TABLE).select("id").eq("id",material.id).eq("user_id",owner).eq("status","ready").single();
      if(row.error)throw row.error;
      const result=await bucket.download(objectPath(owner,material.id));
      if(result.error)throw result.error;
      blob=result.data;
    }else{
      const stored=await materialStore(owner,material.id,"readonly",(store,key)=>store.get(key));
      if(!stored?.pdf)throw new Error("This older PDF is not stored on this device. Re-upload the original.");
      blob=stored.pdf;
    }
    await checkOwner(owner);
    const url=URL.createObjectURL(blob), a=document.createElement("a");
    a.href=url; a.download=material.name.replace(/\.[^.]+$/,"")+"-recalro.pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
  window.R.deleteMaterialPdf=async material=>{
    const {owner,db,bucket}=await cloudContext();
    if(material.storage!=="cloud")return materialStore(owner,material.id,"readwrite",(store,key)=>store.delete(key));
    const result=await bucket.remove([objectPath(owner,material.id)]);
    if(result.error)throw result.error;
    await checkOwner(owner);
    const deleted=await db.from(TABLE).delete().eq("id",material.id).eq("user_id",owner);
    if(deleted.error)throw deleted.error;
  };
  async function brandedPaperBytes(paper) {
    if (!/^[a-f0-9]{64}$/.test(paper.id) || paper.file !== `/past-papers/${paper.id}.pdf`) throw new Error('Invalid past paper.');
    const [, input, logo, qr] = await Promise.all([loadTools(), getBytes(paper.file), getBytes('/assets/recalro-mark-2026.png'), getBytes('/assets/recalro-qr.png')]);
    return window.RecalroBrandPdf.brandPdf(input, { logo, qr });
  }
  window.R.previewBrandedPaper = async (paper) => {
    const target = window.open("", "_blank");
    if (!target) throw new Error("Allow pop-ups to open a branded preview.");
    try {
      target.opener = null;
      target.document.body.textContent = "Preparing branded PDF…";
      const bytes = await brandedPaperBytes(paper);
      const url = URL.createObjectURL(new Blob([bytes], { type:"application/pdf" }));
      target.location.replace(url);
      const timer = setInterval(() => { if (target.closed) { URL.revokeObjectURL(url); clearInterval(timer); } }, 3000);
    } catch (error) { target.close(); throw error; }
  };
  window.R.downloadBrandedPaper = async (paper) => {
    const bytes = await brandedPaperBytes(paper);
    const url = URL.createObjectURL(new Blob([bytes], { type:'application/pdf' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `recalro-${paper.id.slice(0,12)}.pdf`; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
})();
