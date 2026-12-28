'use strict';
const pdfLib = typeof module !== 'undefined' && module.exports ? require('pdf-lib') : window.PDFLib;
const { PDFDocument, StandardFonts, rgb, degrees, PDFString } = pdfLib;

const NAVY = rgb(0, 0, 0), CYAN = rgb(0, 0, 0), ORANGE = rgb(0, 0, 0);
const A4 = [595.28, 841.89];

function link(pdf, page, x, y, width, height) {
  const annotation = pdf.context.obj({ Type:'Annot', Subtype:'Link', Rect:[x,y,x+width,y+height], Border:[0,0,0], A:{ Type:'Action', S:'URI', URI:PDFString.of('https://recalro.com') } });
  page.node.addAnnot(pdf.context.register(annotation));
}

// Preserve the original page as a PDF object inside a new page with real margins.
// This does not OCR or rewrite scanned questions and cannot repair original errors.
async function brandPdf(input, assets, options = {}) {
  const source = await PDFDocument.load(input);
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  if (!assets) {
    const fs = require('fs');
    const path = require('path');
    assets = { logo:await fs.promises.readFile(path.join(__dirname, '../assets/recalro-mark-2026.png')), qr:await fs.promises.readFile(path.join(__dirname, '../assets/recalro-qr.png')) };
  }
  const logo = await pdf.embedPng(assets.logo);
  const qr = await pdf.embedPng(assets.qr);
  const originals = await pdf.embedPages(source.getPages());
  const total = originals.length + (options.compact ? 0 : 1);
  const frame = (page, n) => {
    const [width, height] = A4;
    page.drawImage(logo, { x:39, y:height-44, width:25, height:25 });
    page.drawText('RECALRO', { x:70, y:height-35, size:14, font:bold, color:NAVY });
    page.drawLine({ start:{ x:39,y:height-53 }, end:{ x:width-39,y:height-53 }, thickness:0.8, color:CYAN });
    page.drawText('recalro.com', { x:110, y:height/2-60, size:47, font:bold, color:CYAN, opacity:0.07, rotate:degrees(32) });
    page.drawLine({ start:{ x:39,y:64 }, end:{ x:width-39,y:64 }, thickness:0.8, color:CYAN });
    page.drawImage(logo, { x:39,y:16,width:22,height:22 });
    page.drawText('RECALRO', { x:65,y:22,size:11,font:bold,color:NAVY });
    const slogan = 'OLAMILEKAN DEY FOR YOU', sloganSize = 18;
    page.drawText(slogan, { x:(width-bold.widthOfTextAtSize(slogan,sloganSize))/2, y:43, size:sloganSize,font:bold,color:NAVY });
    const cta = 'Continue learning at recalro.com';
    page.drawText(cta, { x:(width-normal.widthOfTextAtSize(cta,8))/2, y:25, size:8,font:normal,color:NAVY });
    link(pdf,page,(width-normal.widthOfTextAtSize(cta,8))/2,23,normal.widthOfTextAtSize(cta,8),12);
    const number = `Page ${n} of ${total}`;
    page.drawText(number, { x:width-39-normal.widthOfTextAtSize(number,8),y:22,size:8,font:normal,color:NAVY });
  };
  originals.forEach((original, i) => {
    const page = pdf.addPage(A4);
    const availableWidth = A4[0]-78, availableHeight = A4[1]-135;
    const scale = Math.min(availableWidth/original.width, availableHeight/original.height);
    const width = original.width*scale, height = original.height*scale;
    page.drawPage(original, { x:(A4[0]-width)/2, y:76+(availableHeight-height)/2, width, height });
    frame(page, i+1);
  });
  if (!options.compact) {
  const last = pdf.addPage(A4);
  last.drawImage(logo, { x:247,y:570,width:100,height:100 });
  const heading = "YOUR LEARNING DOESN'T END HERE.";
  last.drawText(heading, { x:(A4[0]-bold.widthOfTextAtSize(heading,18))/2,y:520,size:18,font:bold,color:NAVY });
  const lines = ['Keep practising, explore more past questions', 'and study smarter with Recalro.'];
  lines.forEach((line,i) => last.drawText(line, { x:(A4[0]-normal.widthOfTextAtSize(line,12))/2,y:484-i*19,size:12,font:normal,color:NAVY }));
  last.drawImage(qr, { x:237,y:292,width:120,height:120 });
  const cta = 'Visit recalro.com';
  last.drawText(cta, { x:(A4[0]-bold.widthOfTextAtSize(cta,14))/2,y:268,size:14,font:bold,color:ORANGE });
  link(pdf,last,237,265,120,150);
  frame(last,total);
  }
  pdf.setTitle('Recalro academic paper');
  pdf.setProducer('Recalro');
  const output = await pdf.save();
  return typeof Buffer === 'undefined' ? output : Buffer.from(output);
}
if (typeof module !== 'undefined' && module.exports) module.exports = { brandPdf };
else window.RecalroBrandPdf = { brandPdf };
