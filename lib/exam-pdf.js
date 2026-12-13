/* Direct, searchable PDF export for reviewed AI exam transcriptions. */
(function () {
  'use strict';
  function cleanExam(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const promotional = line => /^\s*(?:powered|brought to you|follow us|join our|visit our|download more)\b.*(?:eksubro|whatsapp|telegram|https?:|@)/i.test(line)
      || /^\s*(?:#{1,6}\s*)?eksubro\s*$/i.test(line)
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
    let value = line.replace(/^\s*#{1,6}\s*/, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\$+/g, '')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
      .replace(/\\(alpha|beta|gamma|theta|lambda|mu|pi|rho|sigma|Delta|times|cdot|leq|geq|infty)\b/g, (_, name) => ({alpha:'α',beta:'β',gamma:'γ',theta:'θ',lambda:'λ',mu:'μ',pi:'π',rho:'ρ',sigma:'σ',Delta:'Δ',times:'×',cdot:'·',leq:'≤',geq:'≥',infty:'∞'})[name]);
    for (let i = 0; i < 8; i++) value = value.replace(/\\(?:text|textrm|textbf|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, '$1');
    return value.replace(/\\sqrt\{([^{}]+)\}/g,'√($1)').replace(/\\(sum|int|partial|nabla|pm|neq|approx|rightarrow|Omega|omega|phi|epsilon|degree)\b/g,(_,n)=>({sum:'∑',int:'∫',partial:'∂',nabla:'∇',pm:'±',neq:'≠',approx:'≈',rightarrow:'→',Omega:'Ω',omega:'ω',phi:'φ',epsilon:'ε',degree:'°'})[n]).replace(/\\&/g, '&').replace(/\\(?:left|right)\b/g, '').replace(/\\[,;! ]/g, ' ').trim();
  }
  function examBlocks(lines) {
    const blocks = [];
    const textBlocks = text => {
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^\s*(?:\$\$|\\\[|\\\]|```(?:latex|tex|markdown)?)\s*$/.test(line)) continue;
        if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:|-]+\|\s*$/.test(lines[i+1] || '')) {
          const cells = value => value.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => plain(cell));
          const rows = [cells(line)]; i += 2;
          while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
          i--; blocks.push({ type:'table', rows });
        } else blocks.push({ type:'text', text:line });
      }
    };
    const source = lines.join('\n');
    const arrays = /\\begin\{(array|tabular|matrix|pmatrix|bmatrix|vmatrix|Vmatrix)\}([\s\S]*?)\\end\{\1\}/g;
    let cursor = 0;
    for (const match of source.matchAll(arrays)) {
      textBlocks(source.slice(cursor, match.index));
      let content = match[2];
      if (['array','tabular'].includes(match[1])) content = content.replace(/^\s*\{[^{}]*\}/, '');
      content = content.replace(/\\hline\b|\\cline\{[^}]*\}/g, '');
      const rows = content.split(/\\\\(?:\[[^\]]*\])?/).map(row => row.trim()).filter(Boolean).map(row => row.split(/(?<!\\)&/).map(cell => plain(cell)));
      if (rows.length) blocks.push({ type:'table', rows });
      cursor = match.index + match[0].length;
    }
    textBlocks(source.slice(cursor));
    return blocks;
  }
  async function createExamPdf({ title, text, kind = 'exam' }, assets, libraries) {
    const { PDFDocument, rgb, degrees, PDFString } = libraries.pdfLib;
    const pdf = await PDFDocument.create(); pdf.registerFontkit(libraries.fontkit);
    const regular = await pdf.embedFont(assets.regular,{subset:true}), bold = await pdf.embedFont(assets.bold,{subset:true});
    const logo = await pdf.embedPng(assets.logo);
    const navy = rgb(0,0,0), teal = rgb(0,0,0), width = 595.28, height = 841.89, margin = 44, bottom = 94;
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
    const drawTable = rows => {
      const columns = Math.max(...rows.map(row => row.length)), size = columns > 5 ? 9 : 10, padding = 6, lineHeight = size*1.4;
      const weights = Array.from({length:columns}, (_, col) => Math.max(35, Math.min(160, Math.max(...rows.map(row => regular.widthOfTextAtSize(row[col] || '',size)+padding*2)))));
      const totalWeight = weights.reduce((a,b) => a+b,0), widths = weights.map(weight => weight/totalWeight*(width-margin*2));
      const layout = (row, header=false) => widths.map((columnWidth,col) => wrap(row[col] || '',header ? bold : regular,size,columnWidth-padding*2));
      const headerCells = layout(rows[0],true), headerLines = Math.max(1,...headerCells.map(cell => cell.length)), headerHeight = headerLines*lineHeight+padding*2;
      const heights = rows.map((row,index) => Math.max(1,...layout(row,index===0).map(cell => cell.length))*lineHeight+padding*2);
      const totalHeight = heights.reduce((a,b) => a+b,0);
      if (totalHeight <= height-86-bottom && totalHeight > y-bottom) newPage();
      const rowPart = (cells, from, count, header) => {
        const rowHeight = count*lineHeight+padding*2; let x = margin;
        widths.forEach((columnWidth,col) => {
          page.drawRectangle({x,y:y-rowHeight,width:columnWidth,height:rowHeight,borderColor:teal,borderWidth:.5,...(header ? {color:rgb(.95,.95,.95)} : {})});
          (cells[col] || []).slice(from,from+count).forEach((line,j) => {
            const font = header ? bold : regular;
            const numeric = !header && /^[-+]?\d[\d,.]*$/.test(line);
            page.drawText(line,{x:numeric ? x+columnWidth-padding-font.widthOfTextAtSize(line,size) : x+padding,y:y-padding-size-j*lineHeight,size,font,color:navy});
          });
          x += columnWidth;
        });
        y -= rowHeight;
      };
      rows.forEach((row,index) => {
        const cells = layout(row,index===0), lines = Math.max(1,...cells.map(cell => cell.length)); let offset = 0;
        if (heights[index] <= height-86-bottom-headerHeight && heights[index] > y-bottom) {
          newPage(); if (index && headerHeight < 120) rowPart(headerCells,0,headerLines,true);
        }
        while (offset < lines) {
          const available = Math.floor((y-bottom-padding*2)/lineHeight);
          if (available < 1) { newPage(); if (index && headerHeight < 120) rowPart(headerCells,0,headerLines,true); continue; }
          const count = Math.min(available,lines-offset); rowPart(cells,offset,count,index===0); offset += count;
        }
      });
      y -= 12;
    };
    const sections = kind === 'notes' ? [{header:[title],body:String(text || '').replace(/\r/g,'').split('\n')}] : cleanExam(text);
    for (const section of sections) {
      newPage();
      (section.header.length ? section.header : [title]).forEach((line,index) => draw(line,{centered:true,strong:true,size:index === 0 ? 14 : 12}));
      y -= 10;
      for (const block of examBlocks(section.body)) {
        if (block.type === 'table') { drawTable(block.rows); continue; }
        const line = block.text;
        if (!line.trim()) { y -= 5; continue; }
        draw(line,{strong:/^\s*#{1,6}\s+/.test(line)||/^\s*(?:question\s*\d+|instructions?\b)/i.test(line),size:/^\s*#{1,2}\s+/.test(line)?13:11});
      }
    }
    const qr = assets.qr ? await pdf.embedPng(assets.qr) : null;
    const pages = pdf.getPages();
    pages.forEach((sheet,index) => {
      sheet.drawImage(logo,{x:margin,y:height-55,width:27,height:27});
      sheet.drawText('RECALRO',{x:(width-bold.widthOfTextAtSize('RECALRO',14))/2,y:height-43,size:14,font:bold,color:navy});
      sheet.drawLine({start:{x:margin,y:height-65},end:{x:width-margin,y:height-65},thickness:.6,color:teal});
      sheet.drawText('recalro.com',{x:125,y:height/2-40,size:45,font:bold,color:teal,opacity:.055,rotate:degrees(32)});
      sheet.drawLine({start:{x:margin,y:76},end:{x:width-margin,y:76},thickness:.6,color:teal});
      const campaign = 'OLAMILEKAN DEY FOR YOU';
      sheet.drawText(campaign,{x:(width-bold.widthOfTextAtSize(campaign,18))/2,y:52,size:18,font:bold,color:navy});
      sheet.drawImage(logo,{x:margin,y:15,width:22,height:22});
      sheet.drawText('RECALRO',{x:margin+27,y:23,size:11,font:bold,color:navy});
      const cta = 'Continue learning at recalro.com', ctaWidth = regular.widthOfTextAtSize(cta,8), ctaX = (width-ctaWidth)/2;
      sheet.drawText(cta,{x:ctaX,y:23,size:8,font:regular,color:navy});
      const annotation = pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[ctaX,20,ctaX+ctaWidth,33],Border:[0,0,0],A:{Type:'Action',S:'URI',URI:PDFString.of('https://recalro.com')}});
      sheet.node.addAnnot(pdf.context.register(annotation));
      if (qr && index === pages.length-1) sheet.drawImage(qr,{x:width-margin-35,y:30,width:35,height:35});
      const number = `Page ${index+1} of ${pages.length}`;
      sheet.drawText(number,{x:width-margin-regular.widthOfTextAtSize(number,8),y:15,size:8,font:regular,color:navy});
    });
    pdf.setTitle(title); pdf.setProducer('Recalro'); return pdf.save();
  }
  const api = { cleanExam, examBlocks, createExamPdf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.RecalroExamPdf = api;
})();
