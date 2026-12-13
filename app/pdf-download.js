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
  window.R.prepareMaterialPdf = async (file,subject) => {
    const owner = await ownerId(), id=crypto.randomUUID();
    if (!file.size || file.size>25*1024*1024) throw new Error("Choose a nonempty file under 25 MB.");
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
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.92)); if(!blob)throw new Error("Image conversion failed.");
          const pdf=await window.PDFLib.PDFDocument.create(), embedded=await pdf.embedJpg(await blob.arrayBuffer());
          const p=pdf.addPage([595.28,841.89]), factor=Math.min(595.28/embedded.width,841.89/embedded.height), w=embedded.width*factor,h=embedded.height*factor;
          p.drawImage(embedded,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h}); input=await pdf.save();
        } finally {img.close();}
      } else throw new Error("Unsupported format. Export Word or PowerPoint files as PDF first.");
      bytes=await window.RecalroBrandPdf.brandPdf(input,{logo,qr});
    }
    if(await ownerId()!==owner)throw new Error("Account changed during processing.");
    await materialStore(owner,id,"readwrite",(store,key)=>store.put({original:file,pdf:new Blob([bytes],{type:"application/pdf"})},key));
    return {id,subject:subject.id,name:file.name,size:file.size,type:file.type,addedAt:new Date().toISOString(),text,courseCode:subject.courseCode||"",courseTitle:subject.name,level:subject.level||null,semester:subject.semester||null,branded:true,storage:"device"};
  };
  window.R.downloadMaterialPdf=async material=>{
    const owner=await ownerId(), stored=await materialStore(owner,material.id,"readonly",(store,key)=>store.get(key));
    if(!stored?.pdf)throw new Error("This PDF is not stored on this device. Re-upload the original.");
    if(await ownerId()!==owner)throw new Error("Account changed.");
    const url=URL.createObjectURL(stored.pdf), a=document.createElement("a");
    a.href=url; a.download=material.name.replace(/\.[^.]+$/,"")+"-recalro.pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
  window.R.deleteMaterialPdf=async id=>materialStore(await ownerId(),id,"readwrite",(store,key)=>store.delete(key));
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
