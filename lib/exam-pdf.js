/* Direct, searchable PDF export for reviewed AI exam transcriptions. */
(function () {
  'use strict';
  function cleanExam(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const promotional = line => /^\s*(?:compiled|prepared|uploaded|distributed|powered|brought to you|follow us|join our|visit our|download more)\b.*(?:eksubro|whatsapp|telegram|https?:|@)/i.test(line)
      || /^\s*(?:#{1,6}\s*)?eksubro\b/i.test(line)
      || /^\s*(?:phone|telephone|whatsapp|contact(?: us)?|telegram|email)\s*[:+\d]/i.test(line)
      || /^\s*(?:https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,})\s*$/i.test(line);
    const cleaned = lines.filter(line => !promotional(line));
    const sections = []; let header = [], body = [], inHeader = false, explicit = false;
    for (const line of cleaned) {
      if (/^\s*\[EXAM HEADER\]\s*$/i.test(line)) {
        if (body.some(line => line.trim())) { sections.push({ header, body }); header = []; body = []; }
        inHeader = true; explicit = true; continue;
      }
      if (/^\s*\[\/EXAM HEADER\]\s*$/i.test(line)) { inHeader = false; continue; }
      if (inHeader) header.push(line.replace(/^\s*#{1,6}\s*/, '').trim()); else body.push(line);
    }
    if (!explicit) {
      const start = body.findIndex(line => /^\s*(?:#{1,6}\s*)?(?:question\s*\d+|instructions?\b|answer\s+(?:any|all)|\d+[.)]\s|\(?[a-z]\)\s)/i.test(line));
      if (start > 0 && start < 25) { header = body.slice(0, start).map(line => line.replace(/^\s*#{1,6}\s*/, '').trim()); body = body.slice(start); }
    }
    sections.push({ header:header.filter(Boolean), body });
    return sections;
  }
  function plain(line) {
    return line.replace(/^\s*#{1,6}\s*/, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\$+/g, '')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
      .replace(/\\(alpha|beta|gamma|theta|lambda|mu|pi|rho|sigma|Delta|times|cdot|leq|geq|infty)\b/g, (_, name) => ({alpha:'α',beta:'β',gamma:'γ',theta:'θ',lambda:'λ',mu:'μ',pi:'π',rho:'ρ',sigma:'σ',Delta:'Δ',times:'×',cdot:'·',leq:'≤',geq:'≥',infty:'∞'})[name]);
  }
  async function createExamPdf({ title, text }, assets, libraries) {
    const { PDFDocument, rgb, degrees } = libraries.pdfLib;
    const pdf = await PDFDocument.create(); pdf.registerFontkit(libraries.fontkit);
    const regular = await pdf.embedFont(assets.regular), bold = await pdf.embedFont(assets.bold);
    const logo = await pdf.embedPng(assets.logo);
    const navy = rgb(.03,.14,.23), teal = rgb(.02,.55,.54), width = 595.28, height = 841.89, margin = 44, bottom = 94;
    let page, y;
    const newPage = () => { page = pdf.addPage([width,height]); y = height - 86; };
    const wrap = (text, font, size, maxWidth) => {
      const result = []; let current = '';
      for (const word of text.split(/\s+/)) {
        if (current && font.widthOfTextAtSize(current+' '+word,size) > maxWidth) { result.push(current); current = ''; }
        if (font.widthOfTextAtSize(word,size) > maxWidth) {
          for (const char of word) { if (current && font.widthOfTextAtSize(current+char,size) > maxWidth) { result.push(current); current = ''; } current += char; }
        } else current += (current ? ' ' : '') + word;
      }
      if (current) result.push(current); return result;
    };
    const draw = (value, { centered=false, strong=false, size=11 } = {}) => {
      const font = strong ? bold : regular;
      const lines = wrap(plain(value),font,size,width-margin*2);
      for (const line of lines) {
        if (y < bottom + size*1.5) newPage();
        page.drawText(line,{x:centered ? (width-font.widthOfTextAtSize(line,size))/2 : margin,y,size,font,color:navy}); y -= size*1.55;
      }
      y -= 4;
    };
    const sections = cleanExam(text);
    for (const section of sections) {
      newPage();
      (section.header.length ? section.header : [title]).forEach((line,index) => draw(line,{centered:true,strong:true,size:index === 0 ? 14 : 12}));
      y -= 10;
      for (const line of section.body) {
        if (!line.trim()) { y -= 5; continue; }
        draw(line,{strong:/^\s*(?:#{1,6}\s*)?(?:question\s*\d+|instructions?\b)/i.test(line),size:11});
      }
    }
    const pages = pdf.getPages();
    pages.forEach((sheet,index) => {
      sheet.drawImage(logo,{x:margin,y:height-55,width:27,height:27});
      sheet.drawText('RECALRO',{x:(width-bold.widthOfTextAtSize('RECALRO',14))/2,y:height-43,size:14,font:bold,color:navy});
      sheet.drawLine({start:{x:margin,y:height-65},end:{x:width-margin,y:height-65},thickness:.6,color:teal});
      sheet.drawText('recalro.com',{x:125,y:height/2-40,size:45,font:bold,color:teal,opacity:.055,rotate:degrees(32)});
      sheet.drawLine({start:{x:margin,y:76},end:{x:width-margin,y:76},thickness:.6,color:teal});
      const campaign = 'OLAMILEKAN DEY FOR YOU';
      sheet.drawText(campaign,{x:(width-bold.widthOfTextAtSize(campaign,14))/2,y:53,size:14,font:bold,color:navy});
      const number = `Page ${index+1} of ${pages.length}`;
      sheet.drawText(number,{x:width-margin-regular.widthOfTextAtSize(number,8),y:29,size:8,font:regular,color:navy});
    });
    pdf.setTitle(title); pdf.setProducer('Recalro'); return pdf.save();
  }
  const api = { cleanExam, createExamPdf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.RecalroExamPdf = api;
})();
