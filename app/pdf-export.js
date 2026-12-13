/* Shared print layout for generated study materials and reviewed paper drafts. */
(function () {
  'use strict';
  const R = window.R;
  R.printBrandedDocument = async (target, { title, subtitle = '', text }) => {
    const doc = target.document;
    doc.title = `${title} - Recalro`;
    const style = doc.createElement('style');
    style.textContent = `
      @page { size: A4; margin: 20mm 17mm 24mm;
        @top-left { content: "RECALRO"; font: bold 10pt Arial, sans-serif; color: #09243b; padding-left: 11mm; background: url("${new URL('/assets/recalro-mark-2026.png', window.location.href).href}") left center / 9mm 9mm no-repeat; }
        @bottom-left { content: "RECALRO"; font: bold 7pt Arial, sans-serif; color: #09243b; padding-left: 9mm; background: url("${new URL('/assets/recalro-mark-2026.png', window.location.href).href}") left center / 7mm 7mm no-repeat; }
        @bottom-center { content: "OLAMILEKAN DEY FOR YOU"; font: 800 14pt Arial, sans-serif; white-space: nowrap; color: #09243b; }
        @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt Arial, sans-serif; color: #18324a; }
      }
      * { box-sizing: border-box; } body { margin: 0; color: #12283a; background: #fff; font: 11pt/1.55 Arial, sans-serif; }
      .pdf-header { display: none; }
      .pdf-header img, .pdf-footer-brand img { width: 9mm; height: 9mm; object-fit: contain; }
      .pdf-footer { display: none; }
      .pdf-footer-brand { display: flex; gap: 2mm; align-items: center; font-size: 7pt; font-weight: bold; }
      .pdf-campaign { text-align: center; font-size: 14pt; line-height: 1.15; font-weight: 800; color: #09243b; white-space: nowrap; }
      .pdf-campaign a { display: block; margin-top: 2mm; font-size: 7pt; font-weight: 400; color: #24465a; text-decoration: none; }
      .pdf-watermark { position: fixed; top: 39%; left: 10%; font: bold 42pt Arial, sans-serif; color: rgba(0, 140, 130, .07); transform: rotate(-32deg); pointer-events: none; }
      main { position: relative; } h1 { font-size: 19pt; line-height: 1.18; margin: 0 0 4mm; } .pdf-subtitle { color: #526574; margin-bottom: 5mm; }
      .pdf-line { margin: 0 0 2mm; white-space: pre-wrap; overflow-wrap: anywhere; } .pdf-question { font-weight: 700; break-after: avoid; }
      .pdf-content h2, .pdf-content h3, .pdf-content h4 { break-after: avoid; margin: 6mm 0 2mm; }
      .pdf-content p, .pdf-content li { overflow-wrap: anywhere; } .pdf-content table { border-collapse: collapse; width: 100%; font-size: 9pt; margin: 4mm 0; } .pdf-content th, .pdf-content td { border: .5pt solid #aab9be; padding: 2mm; text-align: left; } .pdf-content tr { break-inside: avoid; }
      .m-frac { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; line-height: 1.2; } .m-frac > span:first-child { border-bottom: .7pt solid; } .m-root { border-top: .7pt solid; } .md-math { margin: 3mm 0; }
      .pdf-promo { break-before: page; page-break-before: always; text-align: center; padding-top: 35mm; } .pdf-promo img.mark { width: 30mm; height: 30mm; object-fit: contain; } .pdf-promo img.qr { display: block; width: 36mm; height: 36mm; margin: 12mm auto 4mm; } .pdf-promo h2 { margin: 9mm 0 4mm; font-size: 19pt; } .pdf-promo a { color: #d85e00; font-weight: bold; }
    `;
    doc.head.append(style);
    const image = (cls, src) => { const el = doc.createElement('img'); el.className = cls; el.src = new URL(src, window.location.href).href; el.alt = ''; return el; };
    const header = doc.createElement('header'); header.className = 'pdf-header'; header.append(image('', '/assets/recalro-mark-2026.png'), doc.createTextNode('RECALRO'));
    const watermark = doc.createElement('div'); watermark.className = 'pdf-watermark'; watermark.textContent = 'recalro.com'; watermark.setAttribute('aria-hidden','true');
    const footer = doc.createElement('footer'); footer.className = 'pdf-footer';
    const brand = doc.createElement('div'); brand.className = 'pdf-footer-brand'; brand.append(image('', '/assets/recalro-mark-2026.png'), doc.createTextNode('RECALRO'));
    const campaign = doc.createElement('div'); campaign.className = 'pdf-campaign'; campaign.textContent = 'OLAMILEKAN DEY FOR YOU';
    const link = doc.createElement('a'); link.href = 'https://recalro.com'; link.textContent = 'Done revising? Continue learning at recalro.com'; campaign.append(link);
    footer.append(brand, campaign, doc.createElement('span'));
    const main = doc.createElement('main'), heading = doc.createElement('h1'); heading.textContent = title; main.append(heading);
    if (subtitle) { const el = doc.createElement('p'); el.className = 'pdf-subtitle'; el.textContent = subtitle; main.append(el); }
    const content = doc.createElement('div'); content.className = 'pdf-content';
    if (typeof R.md === 'function') { content.innerHTML = R.md(String(text || '')); content.querySelectorAll('button').forEach(button => button.remove()); content.querySelectorAll('details').forEach(details => details.open = true); }
    else { const pre = doc.createElement('div'); pre.className = 'pdf-line'; pre.textContent = String(text || ''); content.append(pre); }
    main.append(content);
    const promo = doc.createElement('section'); promo.className = 'pdf-promo';
    const promoHeading = doc.createElement('h2'); promoHeading.textContent = "YOUR LEARNING DOESN'T END HERE.";
    const promoText = doc.createElement('p'); promoText.textContent = 'Keep practising, explore more past questions and study smarter with Recalro.';
    const promoLink = doc.createElement('a'); promoLink.href = 'https://recalro.com'; promoLink.textContent = 'Visit recalro.com';
    promo.append(image('mark','/assets/recalro-mark-2026.png'), promoHeading, promoText, image('qr','/assets/recalro-qr.png'), promoLink);
    doc.body.replaceChildren(header, watermark, footer, main, promo);
    await Promise.all([...doc.images].map(img => img.decode?.().catch(() => {}) || Promise.resolve()));
    target.focus(); target.print();
  };
})();
