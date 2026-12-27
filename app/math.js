/* Mathematical rendering with KaTeX (vendor/katex, MIT), loaded lazily.

   Any element with class "tex" and a data-tex attribute is typeset when it appears in
   the page; pages without maths never download KaTeX. Content stays readable before
   KaTeX loads because callers put a plain-text/HTML fallback inside the element.

   R.math.texify(escapedHtml)  wraps $…$, $$…$$, \(…\), \[…\] in escaped text as .tex spans
   R.math.render(root)         typesets pending .tex elements under root (returns a promise)
   A MutationObserver calls render automatically for content added to the page. */
(function () {
  "use strict";
  const R = (window.R = window.R || {});
  const BASE = "vendor/katex/";
  let loading = null;

  function loadCss(href) {
    if (document.querySelector(`link[data-katex]`)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.dataset.katex = "1";
    document.head.append(l);
  }
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.async = true; s.onload = resolve; s.onerror = () => reject(new Error(`Could not load ${src}`));
      document.head.append(s);
    });
  }
  function ensureKatex() {
    if (window.katex) return Promise.resolve(window.katex);
    if (!loading) {
      loadCss(BASE + "katex.min.css");
      loading = loadScript(BASE + "katex.min.js")
        .then(() => loadScript(BASE + "contrib/mhchem.min.js").catch(() => {}))
        .then(() => window.katex)
        .catch((error) => { loading = null; console.warn("Recalro: maths renderer unavailable; showing plain formulas.", error); return null; });
    }
    return loading;
  }

  async function render(root = document.body) {
    if (!root || !root.querySelectorAll) return 0;
    const nodes = [...root.querySelectorAll(".tex[data-tex]:not([data-tex-done])")];
    if (root.matches?.(".tex[data-tex]:not([data-tex-done])")) nodes.unshift(root);
    if (!nodes.length) return 0;
    const katex = await ensureKatex();
    if (!katex) return 0;
    let n = 0;
    for (const el of nodes) {
      if (el.dataset.texDone) continue;
      const display = el.dataset.display === "1";
      try {
        katex.render(el.dataset.tex, el, { displayMode: display, throwOnError: false, strict: "ignore", trust: false, output: "htmlAndMathml" });
        el.dataset.texDone = "1"; n++;
      } catch { el.dataset.texDone = "error"; }
    }
    return n;
  }

  const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const unesc = (s) => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const span = (tex, display, fallback) => `<span class="tex${display ? " tex-display" : ""}" data-tex="${attr(tex)}"${display ? ' data-display="1"' : ""}>${fallback}</span>`;

  /* Input: HTML-escaped text. Output: the same text with maths wrapped for rendering. A
     dollar sign followed by a space or digit after the closing $ is left alone, so prices
     such as "$5 and $10" are not treated as maths. */
  function texify(escaped) {
    let s = String(escaped ?? "");
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => span(unesc(m).trim(), true, m));
    s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => span(unesc(m).trim(), true, m));
    s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => span(unesc(m).trim(), false, m));
    s = s.replace(/(^|[^\\$])\$(?!\s)([^$\n]*?[^\s$\\])\$(?!\d)/g, (_, pre, m) => pre + span(unesc(m), false, m));
    return s;
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; void render(document.body); });
  }
  function watch() {
    if (!window.MutationObserver || !document.body) return;
    new MutationObserver((records) => {
      for (const r of records) for (const node of r.addedNodes) {
        if (node.nodeType === 1 && (node.matches?.(".tex[data-tex]") || node.querySelector?.(".tex[data-tex]"))) { schedule(); return; }
      }
    }).observe(document.body, { childList: true, subtree: true });
    schedule();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch, { once: true });
  else watch();

  R.math = { render, texify, ensure: ensureKatex };
  // Escape plain text and mark any maths in it, for flashcards, vault entries and questions.
  R.texText = (s) => texify(R.esc(s));
})();
