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
  window.R.downloadExamPdf = async (options) => {
    if (!examLoader) examLoader = (async () => {
      await loadTools();
      if (!window.fontkit) await loadScript('/assets/vendor/fontkit.min.js');
      if (!window.RecalroExamPdf) await loadScript('/lib/exam-pdf.js');
    })().catch(error => { examLoader = null; throw error; });
    const [, logo, regular, bold] = await Promise.all([examLoader, getBytes('/assets/recalro-mark-2026.png'), getBytes('/assets/fonts/NotoSans-Regular.ttf'), getBytes('/assets/fonts/NotoSans-Bold.ttf')]);
    const bytes = await window.RecalroExamPdf.createExamPdf(options, { logo, regular, bold }, { pdfLib:window.PDFLib, fontkit:window.fontkit });
    const url = URL.createObjectURL(new Blob([bytes], { type:'application/pdf' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${String(options.title || 'exam-paper').replace(/[^a-z0-9-]+/gi,'-').slice(0,100)}-recalro.pdf`;
    document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url),60000);
  };
  window.R.downloadBrandedPaper = async (paper) => {
    if (!/^[a-f0-9]{64}$/.test(paper.id) || paper.file !== `/past-papers/${paper.id}.pdf`) throw new Error('Invalid past paper.');
    const [, input, logo, qr] = await Promise.all([loadTools(), getBytes(paper.file), getBytes('/assets/recalro-mark-2026.png'), getBytes('/assets/recalro-qr.png')]);
    const bytes = await window.RecalroBrandPdf.brandPdf(input, { logo, qr });
    const url = URL.createObjectURL(new Blob([bytes], { type:'application/pdf' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `recalro-${paper.id.slice(0,12)}.pdf`; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
})();
